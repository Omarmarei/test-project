import { createHash, randomBytes } from 'node:crypto';
import type { LicenceKeys } from '@lablo/crypto';
import { licenceKeys, signKeyPairFromSeed, toBase64Url, tokenHash } from '@lablo/crypto';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { revokeVoucher } from '../admin/licence-admin';
import * as dailyRouteModule from '../src/app/v1/cron/daily/route';
import { groupVoucher } from '../src/buy/format';
import type { PrismaClient } from '../src/generated/prisma/client';
import { BUYER_UNUSED_KEPT_MS, buyerLinks, buyerStopToken, CODE_MAIL_CLAIM_MS, CODE_MAIL_RETRY_MS } from '../src/server/buyer-mail';
import type { DailyCounts, DailyDeps, DailyLimits } from '../src/server/daily';
import { DAILY_LIMITS, dailyJob } from '../src/server/daily';
import { createDb } from '../src/server/db';
import { DIAG_TTL_MS } from '../src/server/diag';
import type { LicenceDeps } from '../src/server/licence';
import { LICENCE_PASS_MS, licenceRoute, newVoucherCode, paymentwallPingback, redeemLicence, voucherHash } from '../src/server/licence';
import type { Mail, MailSetup } from '../src/server/mail';
import { MemoryMailSender, resetMailSetup } from '../src/server/mail';
import { MailMeter } from '../src/server/mail-meter';
import { recipientHash } from '../src/server/mail-token';
import { MemoryRateLimiter } from '../src/server/rate-limit';
import { BUYER_ENDED_KEPT_MS, endDate, REMINDER_WORDS } from '../src/server/reminders';
import { MailRefusal } from '../src/server/resend-sender';
import type { SaleDeps } from '../src/server/sale';
import { createOrder, ORDER_UNPAID_KEPT_MS, saleRoute, salePricesFrom } from '../src/server/sale';
import { sealCode } from '../src/server/seal';
import type { PaymentwallSetup } from '../src/server/stores/paymentwall';
import { storeRefHash } from '../src/server/stores/products';
import { SUBSCRIBE_CONFIRM_MS } from '../src/server/subscribe';
import { TELEMETRY_TTL_MS } from '../src/server/telemetry';

/**
 * The daily job against a real Postgres (decision 16, RELAY step 87c): Vercel's cron calls it once
 * a day. It mails again the codes whose mail was refused (at most so many a run, within its time
 * budget, once whatever runs at once), erases those never mailed within 7 days, and sweeps the rows
 * past their time: the buyers' rows no longer needed, unpaid orders, and the routes' own sweeps.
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
let pending: (() => Promise<void>)[];

const PAIR = signKeyPairFromSeed(new Uint8Array(32).fill(7));
const SIGNER = { publicKey: toBase64Url(PAIR.publicKey), secretKey: PAIR.secretKey };
const SECRET = 'test-pingback-secret-87c';
const SETUP: PaymentwallSetup = { projectKey: 'test-project-key-87c', secretKey: SECRET };
const MAIL_SECRET = 'mail-secret-87c-made-up-for-the-tests';
const PAYMENTWALL = '216.127.71.40';
const PRICES = salePricesFrom({ LABLO_WEB_PRICES: JSON.stringify({ '*': { currency: 'USD', one: '12.99', home: '24.99' } }) });
const BUYER = 'buyer@example.com';
const ORIGIN = 'https://lablo.example';

const mailSetup = (): MailSetup => ({ sender, secret: MAIL_SECRET, origin: null });
const noMail = (): never => {
  throw new Error('on Vercel the email updates need a mail provider, LABLO_MAIL_SECRET and LABLO_SITE_ORIGIN (RELAY step 34)');
};
const noSamsung = (): never => {
  throw new Error('no Samsung purchase here');
};

function licenceDeps(): LicenceDeps {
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
  };
}

function saleDeps(): SaleDeps {
  return { db: () => client, limiter, rateSecret: 'r'.repeat(32), now: () => clock, random: (n) => new Uint8Array(randomBytes(n)), prices: () => PRICES, paymentwall: () => SETUP, mail: mailSetup };
}

const dailyDeps = (changes: Partial<DailyDeps> = {}): DailyDeps => ({ db: () => client, mail: mailSetup, now: () => clock, ...changes });
const run = (changes: Partial<DailyDeps> = {}, limits?: DailyLimits): Promise<DailyCounts> => dailyJob(dailyDeps(changes), ORIGIN, limits);

/** The counts of a run that did nothing but what `changes` says. */
function counts(changes: Partial<DailyCounts> = {}): DailyCounts {
  return {
    codeMails: { sent: 0, failed: 0, none: 0, left: 0 },
    reminders: { sent: 0, failed: 0, none: 0, left: 0 },
    mailsToday: null,
    codesExpired: 0,
    buyerRows: 0,
    endedRows: 0,
    reminderClaims: 0,
    unconfirmedRows: 0,
    unpaidOrders: 0,
    subscribers: 0,
    telemetry: 0,
    diag: 0,
    remoteCodes: 0,
    ...changes,
  };
}
const mails = (changes: Partial<NonNullable<DailyCounts['codeMails']>>): DailyCounts['codeMails'] => ({ sent: 0, failed: 0, none: 0, left: 0, ...changes });

async function settle(): Promise<void> {
  while (pending.length > 0) await pending.shift()!();
}

let addresses = 0;
interface Made {
  readonly order: string;
  readonly code: string;
}

async function made(body: Record<string, unknown> = { product: 'one', lang: 'en', email: BUYER }): Promise<Made> {
  addresses += 1;
  const request = new Request(`${ORIGIN}/v1/licence/order`, { method: 'POST', headers: { 'x-forwarded-for': `198.51.100.${addresses % 250}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const response = await saleRoute('order', (got) => createOrder(got, request), saleDeps);
  expect(response.status).toBe(201);
  return (await response.json()) as Made;
}

const PRODUCT_IDS = { one: 'LABLO_ONE', home: 'LABLO_HOME' } as const;
const PAID = { one: '12.99', home: '24.99' } as const;

/** Paymentwall's signed pingback paying an order (`type` 0) or refunding it (2), then what it left for after its answer. */
async function pay(uid: string, product: 'one' | 'home' = 'one', type: '0' | '2' = '0'): Promise<void> {
  const values: Record<string, string> = { uid, goodsid: PRODUCT_IDS[product], slength: '', speriod: '', type, ref: `ref-${uid}`, sign_version: '3', REVENUE_PAYMENT: PAID[product] };
  const base = Object.keys(values)
    .sort()
    .map((name) => `${name}=${values[name]}`)
    .join('');
  const query = new URLSearchParams({ ...values, sig: createHash('sha256').update(base + SECRET, 'utf8').digest('hex') }).toString();
  const request = new Request(`${ORIGIN}/v1/licence/paymentwall?${query}`, { method: 'GET', headers: { 'x-forwarded-for': PAYMENTWALL } });
  const response = await licenceRoute('paymentwall', (got) => paymentwallPingback(got, request), licenceDeps, {});
  expect([response.status, await response.text()]).toStrictEqual([200, 'OK']);
  await settle();
}

/** A paid order whose code mail the provider refused at the pingback (`mailTries` 1). */
async function refusedAtPayment(body: Record<string, unknown> = { product: 'one', lang: 'en', email: BUYER }): Promise<Made> {
  const order = await made(body);
  const to = typeof body.email === 'string' ? body.email : BUYER;
  sender.refuse(to, true);
  await pay(order.order, body.product as 'one' | 'home');
  sender.refuse(to, false);
  expect(await rowOf(order.order)).toMatchObject({ mailedAt: null, mailTries: 1 });
  return order;
}

const newTv = (): LicenceKeys => licenceKeys(new Uint8Array(randomBytes(32)));

/** `tv` uses `code` now: the licence it gives covers that TV (a One's covered TV). */
async function redeem(code: string, tv: LicenceKeys = newTv()): Promise<void> {
  const request = new Request(`${ORIGIN}/v1/licence/redeem`, {
    method: 'POST',
    headers: { 'x-forwarded-for': '203.0.113.7', 'content-type': 'application/json' },
    body: JSON.stringify({ tvId: tv.tvId, secret: tv.secret, platform: 'webos', appVersion: '1.1.0', code }),
  });
  expect((await redeemLicence(licenceDeps(), request)).status).toBe(200);
  expect(await client.licence.findMany({ where: { voucherHash: voucherHash(code) }, select: { tvIdHash: true, coveredTvIdHash: true } })).toStrictEqual([{ tvIdHash: tv.tvIdHash, coveredTvIdHash: tv.tvIdHash }]);
}

/**
 * A pass bought on the website before step 90b1 (decision 20: it sells a One or a Home since, and
 * `WebOrder_kind` keeps the old orders), as its pingback and code mail left it: the order paid now,
 * its code a pass voucher of one use, its buyer's row with `body`'s address, language and gift
 * tick. Its code mailed, or with `sealed` still sealed: the provider refused it at the payment.
 */
async function passOrder(body: { readonly email?: string; readonly lang?: string; readonly gift?: boolean; readonly sealed?: boolean } = {}): Promise<Made> {
  const code = newVoucherCode((n) => new Uint8Array(randomBytes(n)));
  const order = `o${randomBytes(16).toString('hex')}`;
  const row = `b${randomBytes(16).toString('hex')}`;
  const at = new Date(clock);
  await client.webOrder.create({ data: { id: order, kind: 'pass', codeHash: voucherHash(code), refHash: storeRefHash(`ref-${order}`), createdAt: at, paidAt: at } });
  await client.voucher.create({ data: { codeHash: voucherHash(code), kind: 'pass', maxUses: 1, uses: 0, createdAt: at } });
  const mail = body.sealed === true ? { sealedCode: sealCode(code, row, MAIL_SECRET), mailedAt: null, mailTries: 1 } : { sealedCode: null, mailedAt: at, mailTries: 0 };
  await client.buyerMail.create({ data: { id: row, email: body.email ?? BUYER, lang: body.lang ?? 'en', gift: body.gift ?? false, orderId: order, createdAt: at, ...mail } });
  return { order, code };
}

const rowOf = (orderId: string) => client.buyerMail.findUnique({ where: { orderId } });
/** The codes mailed to `to`, the oldest first. */
const mailedCodes = (to: string = BUYER): string[] =>
  sender
    .sentTo(to)
    .map((mail) => mail.text.split('\n').find((line) => /^[0-9A-Z]{4} [0-9A-Z]{4} [0-9A-Z]{4}$/.test(line)) ?? '')
    .reverse();

const TABLES = ['BuyerMail', 'BuyerReminder', 'WebOrder', 'Licence', 'Seat', 'Household', 'Voucher', 'Trial', 'Subscriber', 'TelemetryEvent', 'DiagReport', 'RemoteCode'];
async function wipe(): Promise<void> {
  for (const table of TABLES) await raw.query(`DELETE FROM "${table}"`);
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
  vi.unstubAllEnvs();
});

const REFUSED_LOG = 'warn: buyer mail: the code mail failed (MAIL_REFUSED); it is tried again';

describe('the code mails still due', () => {
  it('mails a code the provider refused at the payment, the next day, once; a second run mails nothing', async () => {
    const order = await refusedAtPayment();
    clock += DAY;
    expect(await run()).toStrictEqual(counts({ codeMails: mails({ sent: 1 }) }));
    expect(mailedCodes()).toStrictEqual([groupVoucher(order.code)]);
    expect(await rowOf(order.order)).toMatchObject({ sealedCode: null, mailedAt: new Date(clock), mailTries: 1 });
    expect(await run()).toStrictEqual(counts());
    expect(mailedCodes()).toStrictEqual([groupVoucher(order.code)]);
    expect(logged).toStrictEqual([REFUSED_LOG]);
  });

  it('counts a mail refused again, and tries it the day after', async () => {
    const order = await refusedAtPayment();
    sender.refuse(BUYER, true);
    clock += DAY;
    expect(await run()).toStrictEqual(counts({ codeMails: mails({ failed: 1 }) }));
    expect(await rowOf(order.order)).toMatchObject({ mailedAt: null, mailTries: 2 });
    sender.refuse(BUYER, false);
    clock += DAY;
    expect(await run()).toStrictEqual(counts({ codeMails: mails({ sent: 1 }) }));
    expect(mailedCodes()).toStrictEqual([groupVoucher(order.code)]);
  });

  it('mails each code once when two runs go at once (the cron may call twice)', async () => {
    const first = await refusedAtPayment();
    const second = await refusedAtPayment({ product: 'home', lang: 'ar', email: BUYER });
    clock += DAY;
    const [a, b] = await Promise.all([run(), run()]);
    expect(a.codeMails!.sent + b.codeMails!.sent).toBe(2);
    expect(a.codeMails!.failed + b.codeMails!.failed).toBe(0);
    expect(mailedCodes().sort()).toStrictEqual([groupVoucher(first.code), groupVoucher(second.code)].sort());
  });

  it('leaves alone a code a delivery holds, and takes it again once the claim is 10 minutes old', async () => {
    const order = await refusedAtPayment();
    clock += DAY;
    await client.buyerMail.update({ where: { orderId: order.order }, data: { mailedAt: new Date(clock - CODE_MAIL_CLAIM_MS + 1) } });
    expect(await run()).toStrictEqual(counts());
    clock += 1;
    expect(await run()).toStrictEqual(counts({ codeMails: mails({ sent: 1 }) }));
    expect(mailedCodes()).toStrictEqual([groupVoucher(order.code)]);
  });

  it('tries the earliest paid first, at most `mails` a run; the next run takes the rest', async () => {
    const orders: Made[] = [];
    for (let i = 0; i < 3; i++) {
      orders.push(await refusedAtPayment());
      clock += 3_600_000;
    }
    clock += DAY;
    const limits = { ...DAILY_LIMITS, mails: 2 };
    expect(await run({}, limits)).toStrictEqual(counts({ codeMails: mails({ sent: 2 }) }));
    expect(mailedCodes()).toStrictEqual([groupVoucher(orders[0]!.code), groupVoucher(orders[1]!.code)]);
    expect((await rowOf(orders[2]!.order))!.sealedCode).not.toBeNull();
    expect(await run({}, limits)).toStrictEqual(counts({ codeMails: mails({ sent: 1 }) }));
    expect(mailedCodes()).toStrictEqual(orders.map((order) => groupVoucher(order.code)));
  });

  it('starts no mail once the run is past its time budget: the rest are left for the next run, untouched', async () => {
    const orders: Made[] = [];
    for (let i = 0; i < 3; i++) {
      orders.push(await refusedAtPayment());
      clock += 60_000;
    }
    clock += DAY;
    // Each send takes 20 s here: the third would start 40 s in, at the end of the 40 s budget.
    const slow: MailSetup = {
      ...mailSetup(),
      sender: {
        send: async (mail) => {
          clock += 20_000;
          await sender.send(mail);
        },
      },
    };
    expect(DAILY_LIMITS.budgetMs).toBe(40_000);
    expect(await run({ mail: () => slow })).toStrictEqual(counts({ codeMails: mails({ sent: 2, left: 1 }) }));
    expect(await rowOf(orders[2]!.order)).toMatchObject({ mailedAt: null, mailTries: 1 });
    expect((await rowOf(orders[2]!.order))!.sealedCode).not.toBeNull();
    expect(await run()).toStrictEqual(counts({ codeMails: mails({ sent: 1 }) }));
    expect(mailedCodes()).toStrictEqual(orders.map((order) => groupVoucher(order.code)));
  });

  /** A setup whose sender refuses its `nth` mail with `refusal` and sends the others; `tries()` counts what it was asked. */
  function refusingNth(nth: number, refusal: Error): { readonly setup: MailSetup; readonly tries: () => number } {
    let tries = 0;
    const send = async (mail: Mail): Promise<void> => {
      tries += 1;
      if (tries === nth) throw refusal;
      await sender.send(mail);
    };
    return { setup: { ...mailSetup(), sender: { send } }, tries: () => tries };
  }

  it('starts no other mail once the provider refuses one for its quota: that one failed, the rest left for the next run (step 88a)', async () => {
    const orders: Made[] = [];
    for (let i = 0; i < 3; i++) {
      orders.push(await refusedAtPayment());
      clock += 60_000;
    }
    clock += DAY;
    const capped = refusingNth(2, new MailRefusal('MAIL_QUOTA', '429 daily_quota_exceeded'));
    logged = [];
    expect(await run({ mail: () => capped.setup })).toStrictEqual(counts({ codeMails: mails({ sent: 1, failed: 1, left: 1 }) }));
    expect(capped.tries()).toBe(2);
    expect(logged).toStrictEqual(['warn: buyer mail: the code mail failed (MAIL_QUOTA); it is tried again']);
    expect(await rowOf(orders[1]!.order)).toMatchObject({ mailedAt: null, mailTries: 2 });
    expect(await rowOf(orders[2]!.order)).toMatchObject({ mailedAt: null, mailTries: 1 });
    expect(await run()).toStrictEqual(counts({ codeMails: mails({ sent: 2 }) }));
    expect(mailedCodes()).toStrictEqual(orders.map((order) => groupVoucher(order.code)));
  });

  it('says how many mails Resend counted today, as the meter last saw them (step 88b)', async () => {
    await refusedAtPayment();
    clock += DAY;
    const meter = new MailMeter({ limiter: () => new MemoryRateLimiter(), alert: 'no push in these tests', warnAt: 80, now: () => clock });
    const send = async (mail: Mail): Promise<void> => {
      await sender.send(mail);
      await meter.taken({ day: 57, month: 300 });
    };
    expect(await run({ mail: () => ({ ...mailSetup(), sender: { send }, meter }) })).toStrictEqual(counts({ codeMails: mails({ sent: 1 }), mailsToday: 57 }));
    expect(await run({ mail: () => ({ ...mailSetup(), meter }) })).toStrictEqual(counts({ mailsToday: 57 }));
    clock += DAY;
    expect(await run({ mail: () => ({ ...mailSetup(), meter }) })).toStrictEqual(counts({ mailsToday: null }));
  });

  it('goes on after any other refusal: a rate refusal, a refused mail or a provider down stops nothing', async () => {
    for (const code of ['MAIL_RATE', 'MAIL_REFUSED', 'MAIL_DOWN'] as const) {
      await wipe();
      const orders: Made[] = [];
      for (let i = 0; i < 3; i++) orders.push(await refusedAtPayment());
      clock += DAY;
      const refusing = refusingNth(1, new MailRefusal(code, '500 application_error'));
      expect(await run({ mail: () => refusing.setup }), code).toStrictEqual(counts({ codeMails: mails({ sent: 2, failed: 1 }) }));
      expect(refusing.tries(), code).toBe(3);
    }
  });

  it('tries no mail without a mail setup (on Vercel until step 34), so no try is counted; the sweeps still run', async () => {
    const order = await refusedAtPayment();
    const unpaid = await made({ product: 'home', lang: 'fr', email: 'other@example.com' });
    clock += ORDER_UNPAID_KEPT_MS + 1;
    expect(await run({ mail: noMail })).toStrictEqual(counts({ codeMails: null, reminders: null, codesExpired: 1, unpaidOrders: 1 }));
    expect(await rowOf(order.order)).toMatchObject({ sealedCode: null, mailedAt: null, mailTries: 1 });
    expect(await rowOf(unpaid.order)).toBeNull();
    expect(await client.webOrder.findUnique({ where: { id: unpaid.order } })).toBeNull();
  });

  it('erases a code never mailed within 7 days of the payment, and does not mail it', async () => {
    const order = await refusedAtPayment();
    sender.refuse(BUYER, true);
    clock = T0 + CODE_MAIL_RETRY_MS - 1;
    expect(await run()).toStrictEqual(counts({ codeMails: mails({ failed: 1 }) }));
    sender.refuse(BUYER, false);
    clock = T0 + CODE_MAIL_RETRY_MS;
    expect(await run()).toStrictEqual(counts({ codesExpired: 1 }));
    expect(await rowOf(order.order)).toMatchObject({ sealedCode: null, mailedAt: null, mailTries: 2 });
    expect(sender.sentTo(BUYER)).toStrictEqual([]);
  });
});

describe('the buyers’ rows no longer needed', () => {
  it('keeps an unused code’s row 365 days after the payment, then deletes it (the order stays)', async () => {
    const order = await made();
    await pay(order.order);
    clock = T0 + BUYER_UNUSED_KEPT_MS - 1;
    expect(await run()).toStrictEqual(counts());
    clock = T0 + BUYER_UNUSED_KEPT_MS;
    expect(await run()).toStrictEqual(counts({ buyerRows: 1 }));
    expect(await rowOf(order.order)).toBeNull();
    expect(await client.webOrder.findUnique({ where: { id: order.order } })).not.toBeNull();
  });

  it('deletes a used One’s or Home’s code row once its mail went, in the run that mails it: neither ends, so no reminder is due', async () => {
    const one = await refusedAtPayment();
    const home = await refusedAtPayment({ product: 'home', lang: 'en', email: BUYER });
    await redeem(one.code);
    await redeem(home.code);
    sender.refuse(BUYER, true);
    clock += DAY;
    expect(await run()).toStrictEqual(counts({ codeMails: mails({ failed: 2 }) }));
    expect([await rowOf(one.order), await rowOf(home.order)].map((row) => row !== null)).toStrictEqual([true, true]);
    sender.refuse(BUYER, false);
    clock += DAY;
    expect(await run()).toStrictEqual(counts({ codeMails: mails({ sent: 2 }), buyerRows: 2 }));
    expect(mailedCodes().sort()).toStrictEqual([groupVoucher(one.code), groupVoucher(home.code)].sort());
    expect([await rowOf(one.order), await rowOf(home.order)]).toStrictEqual([null, null]);
  });

  it('deletes a used code’s row once mailed, a gift’s or one bought for oneself, and keeps an unused gift’s or Home’s 365 days', async () => {
    const gift = await made({ product: 'one', lang: 'es', email: 'gift@example.com', gift: true });
    await pay(gift.order);
    const own = await made();
    await pay(own.order);
    const unusedGift = await made({ product: 'one', lang: 'fr', email: 'gift@example.com', gift: true });
    await pay(unusedGift.order);
    const unusedHome = await made({ product: 'home', lang: 'en', email: BUYER });
    await pay(unusedHome.order, 'home');
    expect([sender.sentTo('gift@example.com'), sender.sentTo(BUYER)].map((sent) => sent.length)).toStrictEqual([2, 2]);
    await redeem(gift.code);
    await redeem(own.code);
    clock += DAY;
    // A One bought for oneself never ends: no reminder will be sent about it (decision 20).
    expect(await run()).toStrictEqual(counts({ buyerRows: 2 }));
    expect([await rowOf(gift.order), await rowOf(own.order)]).toStrictEqual([null, null]);
    expect([await rowOf(unusedGift.order), await rowOf(unusedHome.order)].map((row) => row?.sealedCode)).toStrictEqual([null, null]);
    // The unused ones go 365 days after the payment. (A pass bought for oneself, from before step
    // 90b1, stays until 30 days after its end: the reminders' sweep test below.)
    clock = T0 + BUYER_UNUSED_KEPT_MS - 1;
    expect(await run()).toStrictEqual(counts());
    clock += 1;
    expect(await run()).toStrictEqual(counts({ buyerRows: 2 }));
    expect(await client.buyerMail.count()).toBe(0);
  });

  it('keeps an unpaid order 30 days, then deletes it with its row', async () => {
    const unpaid = await made();
    clock = T0 + ORDER_UNPAID_KEPT_MS;
    expect(await run()).toStrictEqual(counts());
    clock += 1;
    expect(await run()).toStrictEqual(counts({ unpaidOrders: 1 }));
    expect([await rowOf(unpaid.order), await client.webOrder.findUnique({ where: { id: unpaid.order } })]).toStrictEqual([null, null]);
    expect(sender.sentTo(BUYER)).toStrictEqual([]);
  });

  it('deletes at most `sweep` rows of each kind a run', async () => {
    const unused = [await made(), await made()];
    for (const order of unused) await pay(order.order);
    const unpaid = [await made(), await made()];
    clock = T0 + BUYER_UNUSED_KEPT_MS;
    const limits = { ...DAILY_LIMITS, sweep: 1 };
    // One paid order's row, and one unpaid order with its row.
    expect(await run({}, limits)).toStrictEqual(counts({ buyerRows: 1, unpaidOrders: 1 }));
    expect(await client.buyerMail.count()).toBe(2);
    expect(await run({}, limits)).toStrictEqual(counts({ buyerRows: 1, unpaidOrders: 1 }));
    expect(await client.buyerMail.count()).toBe(0);
    expect(await client.webOrder.count({ where: { id: { in: unpaid.map((order) => order.order) } } })).toBe(0);
  });
});

describe('the reminders (step 87d): 30 and 7 days before a pass bought for oneself (before step 90b1) ends', () => {
  /** A pass paid and used at T0 ends here. */
  const END = T0 + LICENCE_PASS_MS;
  const OTHER = 'other@example.com';

  /** A pass bought for oneself with `BUYER` (or as `body` says) before step 90b1, paid now, its code used by `tv` now. */
  async function ownPass(tv: LicenceKeys, body: { readonly email?: string; readonly lang?: string; readonly gift?: boolean } = {}): Promise<Made> {
    const order = await passOrder(body);
    await redeem(order.code, tv);
    return order;
  }

  const LANGS_OF = Object.keys(REMINDER_WORDS) as (keyof typeof REMINDER_WORDS)[];
  const subjectStart = (lang: keyof typeof REMINDER_WORDS): string => REMINDER_WORDS[lang].subject.split('{date}')[0]!;
  /** The reminders mailed to `to`, the oldest first, as `<lang> <stage> <subject>` (the code mails left out). */
  const reminders = (to: string = BUYER): string[] =>
    sender
      .sentTo(to)
      .flatMap((mail: Mail) => {
        const lang = LANGS_OF.find((each) => mail.subject.startsWith(subjectStart(each)));
        if (lang === undefined) return [];
        return [`${lang} ${mail.text.split('\n').includes(REMINDER_WORDS[lang].last) ? 7 : 30} ${mail.subject}`];
      })
      .reverse();
  /** What `reminders` shows for the `stage` mail in `lang` about a pass that ends at `end`. */
  const said = (lang: keyof typeof REMINDER_WORDS, stage: 30 | 7, end: number): string => `${lang} ${stage} ${REMINDER_WORDS[lang].subject.replace('{date}', endDate(lang, end))}`;

  /** `tv` takes a seat in a new household, and its licences move there (as `seatIn` does). */
  async function joinHousehold(tv: LicenceKeys): Promise<string> {
    const home = toBase64Url(new Uint8Array(randomBytes(32)));
    const tvIdHash = tokenHash(tv.tvId)!;
    await client.household.create({ data: { id: home, authHash: 'a'.repeat(43) } });
    await client.seat.create({ data: { id: `seat-${randomBytes(8).toString('hex')}`, householdId: home, tvIdHash, labelNonce: 'nonce', labelCt: 'ct' } });
    await client.licence.updateMany({ where: { tvIdHash }, data: { householdId: home, tvIdHash: null } });
    return home;
  }

  /** A household's own row (a TV-store buyer's, step 87f), confirmed or not, made now. */
  async function householdRow(householdId: string, email: string, lang: string, confirmed = true): Promise<string> {
    const id = `b${randomBytes(16).toString('hex')}`;
    await client.buyerMail.create({ data: { id, email, lang, householdId, createdAt: new Date(clock), confirmedAt: confirmed ? new Date(clock) : null } });
    return id;
  }

  it('mails 30 days before the end (29 days left, not 31), then 7 days before, once each; nothing at the end, when its claims go', async () => {
    await ownPass(newTv());
    clock += 2 * DAY;
    await ownPass(newTv(), { email: OTHER });
    clock = END - 29 * DAY;
    expect(await run()).toStrictEqual(counts({ reminders: mails({ sent: 1 }) }));
    expect([reminders(), reminders(OTHER)]).toStrictEqual([[said('en', 30, END)], []]);
    expect(await run()).toStrictEqual(counts());
    // The other pass has 30 days left to the millisecond.
    clock = END - 28 * DAY;
    expect(await run()).toStrictEqual(counts({ reminders: mails({ sent: 1 }) }));
    expect(reminders(OTHER)).toStrictEqual([said('en', 30, END + 2 * DAY)]);
    clock = END - 7 * DAY - 1;
    expect(await run()).toStrictEqual(counts());
    clock += 1;
    expect(await run()).toStrictEqual(counts({ reminders: mails({ sent: 1 }) }));
    expect(reminders()).toStrictEqual([said('en', 30, END), said('en', 7, END)]);
    clock = END - 1;
    expect(await run()).toStrictEqual(counts({ reminders: mails({ sent: 1 }) }));
    expect(reminders(OTHER)).toStrictEqual([said('en', 30, END + 2 * DAY), said('en', 7, END + 2 * DAY)]);
    clock = END;
    expect(await run()).toStrictEqual(counts({ reminderClaims: 2 }));
    expect(await client.buyerReminder.count()).toBe(2);
    expect([reminders().length, reminders(OTHER).length]).toStrictEqual([2, 2]);
  });

  it('sends no reminder in a run whose code mail met the provider’s quota; the next run sends both (step 88a)', async () => {
    await ownPass(newTv());
    clock = END - 29 * DAY;
    const order = await refusedAtPayment();
    clock += 60_000;
    let tries = 0;
    const quota: MailSetup = {
      ...mailSetup(),
      sender: {
        send: () => {
          tries += 1;
          return Promise.reject(new MailRefusal('MAIL_QUOTA', '429 daily_quota_exceeded'));
        },
      },
    };
    expect(await run({ mail: () => quota })).toStrictEqual(counts({ codeMails: mails({ failed: 1 }), reminders: mails({ left: 1 }) }));
    expect(tries).toBe(1);
    expect(await client.buyerReminder.count()).toBe(0);
    expect(await run()).toStrictEqual(counts({ codeMails: mails({ sent: 1 }), reminders: mails({ sent: 1 }) }));
    expect(reminders()).toStrictEqual([said('en', 30, END)]);
    expect(mailedCodes()).toContain(groupVoucher(order.code));
  });

  it('counts a second pass stacked on the same TV: nothing before the first one’s own end, one mail (in the newer row’s language) before the stack’s', async () => {
    const tv = newTv();
    await ownPass(tv);
    clock += DAY;
    await ownPass(tv, { lang: 'fr' });
    const stacked = END + LICENCE_PASS_MS;
    clock = END - 29 * DAY;
    expect(await run()).toStrictEqual(counts());
    clock = stacked - 29 * DAY;
    expect(await run()).toStrictEqual(counts({ reminders: mails({ sent: 1 }) }));
    expect(reminders()).toStrictEqual([said('fr', 30, stacked)]);
  });

  it('follows the licence to the household its TV joined: the household’s own row with the same address sends no second mail, its other address gets its own', async () => {
    const tv = newTv();
    await ownPass(tv);
    // Another household, whose pass ends 10 days later: each owner's end is its own.
    clock += 10 * DAY;
    const neighbour = newTv();
    await ownPass(neighbour, { email: 'third@example.com' });
    const next = await joinHousehold(neighbour);
    clock = END - 29 * DAY;
    expect(await run()).toStrictEqual(counts({ reminders: mails({ sent: 1 }) }));
    const home = await joinHousehold(tv);
    const own = await householdRow(home, BUYER, 'es');
    await householdRow(home, OTHER, 'ar');
    await householdRow(home, 'unconfirmed@example.com', 'en', false);
    clock += DAY;
    expect(await run()).toStrictEqual(counts({ reminders: mails({ sent: 1 }) }));
    expect([reminders(), reminders(OTHER)]).toStrictEqual([[said('en', 30, END)], [said('ar', 30, END)]]);
    clock = END - 6 * DAY;
    // The unconfirmed address got nothing, and went 48 hours after its mail (step 87f1).
    expect(await run()).toStrictEqual(counts({ reminders: mails({ sent: 3 }), unconfirmedRows: 1 }));
    expect(reminders('third@example.com')).toStrictEqual([said('en', 30, END + 10 * DAY)]);
    // The household's row is the newer: its language, and its stop link.
    expect(reminders()).toStrictEqual([said('en', 30, END), said('es', 7, END)]);
    expect(sender.sentTo(BUYER)[0]!.text.split('\n')).toContain(buyerLinks(ORIGIN, 'es', buyerStopToken(own, MAIL_SECRET)).stop);
    expect(reminders(OTHER)).toStrictEqual([said('ar', 30, END), said('ar', 7, END)]);
    expect(sender.sentTo('unconfirmed@example.com')).toStrictEqual([]);
    const claims = await client.buyerReminder.findMany({ select: { owner: true, recipientHash: true, stage: true } });
    const tvIdHash = tokenHash(tv.tvId)!;
    const hash = (email: string): string => recipientHash(email, MAIL_SECRET);
    const owners: Record<string, string> = { [tvIdHash]: 'tv', [home]: 'home', [next]: 'next' };
    const names: Record<string, string> = { [hash(BUYER)]: 'buyer', [hash(OTHER)]: 'other', [hash('third@example.com')]: 'third' };
    expect(claims.map((claim) => `${owners[claim.owner] ?? '?'} ${names[claim.recipientHash] ?? '?'} ${claim.stage}`).sort()).toStrictEqual(['home buyer 7', 'home other 30', 'home other 7', 'next third 30', 'tv buyer 30']);
  });

  it('sends nothing about a pass on a TV with a Home, a gift, a One or Home code, a refunded order or a code no TV used; the sweeps take what is no longer needed', async () => {
    const both = newTv();
    const pass = await ownPass(both, { email: 'both@example.com' });
    const homeOrder = await made({ product: 'home', lang: 'en', email: 'both@example.com' });
    await pay(homeOrder.order, 'home');
    await redeem(homeOrder.code, both);
    clock += DAY;
    // The pass on the TV with a Home, and the Home code's row (used and mailed).
    expect(await run()).toStrictEqual(counts({ buyerRows: 1, endedRows: 1 }));
    expect(await rowOf(pass.order)).toBeNull();
    await ownPass(newTv(), { email: 'gift@example.com', gift: true });
    const home = await made({ product: 'home', lang: 'en', email: 'home@example.com' });
    await pay(home.order, 'home');
    await redeem(home.code);
    const one = await made({ product: 'one', lang: 'en', email: 'one@example.com' });
    await pay(one.order);
    await redeem(one.code);
    // Support's refund (`pnpm licence refund --voucher`): the pingback no longer knows a pass's product id.
    const refunded = await ownPass(newTv(), { email: 'refunded@example.com' });
    expect(await revokeVoucher(client, refunded.code, clock)).toBe(1);
    const unused = await passOrder({ email: 'unused@example.com' });
    expect(await rowOf(refunded.order)).toBeNull();
    // No run until the gift has 30 days left (the cron stopped for a year): the gift's and the
    // One and Home codes' rows go in the same run, and none gets a reminder.
    clock = END + DAY - 30 * DAY;
    expect(await run()).toStrictEqual(counts({ buyerRows: 3 }));
    expect(await rowOf(unused.order)).not.toBeNull();
    clock = END - 3 * DAY;
    expect(await run()).toStrictEqual(counts());
    expect(['gift', 'home', 'one', 'refunded', 'unused', 'both'].flatMap((name) => reminders(`${name}@example.com`))).toStrictEqual([]);
    expect(await client.buyerReminder.count()).toBe(0);
  });

  it('keeps a pass’s row on a TV with a Home while its code mail is due, and sweeps it once the code is erased', async () => {
    const tv = newTv();
    const home = await made({ product: 'home', lang: 'en', email: 'home@example.com' });
    await pay(home.order, 'home');
    await redeem(home.code, tv);
    const order = await passOrder({ sealed: true });
    await redeem(order.code, tv);
    clock += DAY;
    // With no mail setup, the code mail isn't tried and its code stays sealed: the Home code's row goes, the pass's stays.
    expect(await run({ mail: noMail })).toStrictEqual(counts({ codeMails: null, reminders: null, buyerRows: 1 }));
    expect(await rowOf(order.order)).toMatchObject({ mailedAt: null, mailTries: 1 });
    expect((await rowOf(order.order))!.sealedCode).not.toBeNull();
    clock = T0 + CODE_MAIL_RETRY_MS - 1;
    expect(await run({ mail: noMail })).toStrictEqual(counts({ codeMails: null, reminders: null }));
    expect(await rowOf(order.order)).not.toBeNull();
    // 7 days after the payment the code is erased unsent, and the same run's sweep takes the row.
    clock += 1;
    expect(await run({ mail: noMail })).toStrictEqual(counts({ codeMails: null, reminders: null, codesExpired: 1, endedRows: 1 }));
    expect(await rowOf(order.order)).toBeNull();
  });

  it('catches up the days the cron missed in the stage it is in then, never both', async () => {
    clock = T0 - 15 * DAY;
    await ownPass(newTv(), { email: OTHER });
    clock = T0;
    await ownPass(newTv());
    // Nothing ran since: the other pass has 5 days left (its 30-day mail never went), this one 20.
    clock = END - 20 * DAY;
    expect(await run()).toStrictEqual(counts({ reminders: mails({ sent: 2 }) }));
    expect([reminders(), reminders(OTHER)]).toStrictEqual([[said('en', 30, END)], [said('en', 7, END - 15 * DAY)]]);
    clock = END - 3 * DAY;
    expect(await run()).toStrictEqual(counts({ reminders: mails({ sent: 1 }), reminderClaims: 1 }));
    expect([reminders(), reminders(OTHER)]).toStrictEqual([[said('en', 30, END), said('en', 7, END)], [said('en', 7, END - 15 * DAY)]]);
  });

  it('starts both mails again when a renewal moves the end', async () => {
    const tv = newTv();
    await ownPass(tv);
    clock = END - 29 * DAY;
    expect(await run()).toStrictEqual(counts({ reminders: mails({ sent: 1 }) }));
    clock = END - 6 * DAY;
    expect(await run()).toStrictEqual(counts({ reminders: mails({ sent: 1 }) }));
    clock = END - 2 * DAY;
    await ownPass(tv, { lang: 'ar' });
    const renewed = END + LICENCE_PASS_MS;
    expect(await run()).toStrictEqual(counts());
    clock = renewed - 29 * DAY;
    expect(await run()).toStrictEqual(counts({ reminders: mails({ sent: 1 }), reminderClaims: 2 }));
    // The 7-day mail on the last day (the cron missed the six before), when the renewal's own end has passed.
    clock = renewed - DAY;
    expect(await run()).toStrictEqual(counts({ reminders: mails({ sent: 1 }) }));
    expect(reminders()).toStrictEqual([said('en', 30, END), said('en', 7, END), said('ar', 30, renewed), said('ar', 7, renewed)]);
  });

  it('sends each reminder once when two runs go at once (the cron may call twice)', async () => {
    await ownPass(newTv());
    await ownPass(newTv(), { email: OTHER });
    clock = END - 29 * DAY;
    const [a, b] = await Promise.all([run(), run()]);
    expect(a.reminders!.sent + b.reminders!.sent).toBe(2);
    expect(a.reminders!.failed + b.reminders!.failed).toBe(0);
    expect([reminders(), reminders(OTHER)]).toStrictEqual([[said('en', 30, END)], [said('en', 30, END)]]);
    expect(await client.buyerReminder.count()).toBe(2);
  });

  it('deletes the claim of a refused send and counts it; the next run sends it', async () => {
    await ownPass(newTv());
    clock = END - 29 * DAY;
    sender.refuse(BUYER, true);
    expect(await run()).toStrictEqual(counts({ reminders: mails({ failed: 1 }) }));
    expect(await client.buyerReminder.count()).toBe(0);
    expect(logged).toStrictEqual(['warn: buyer mail: a reminder failed (MAIL_REFUSED); it is tried again']);
    sender.refuse(BUYER, false);
    clock += DAY;
    expect(await run()).toStrictEqual(counts({ reminders: mails({ sent: 1 }) }));
    expect(reminders()).toStrictEqual([said('en', 30, END)]);
  });

  it('sends at most `reminders` a run, and starts none past the budget the code mails share; the next run sends the rest', async () => {
    for (const email of [BUYER, OTHER, 'third@example.com']) await ownPass(newTv(), { email });
    clock = END - 30 * DAY;
    const late = await refusedAtPayment({ product: 'home', lang: 'en', email: 'late@example.com' });
    clock = END - 29 * DAY;
    expect(await run({}, { ...DAILY_LIMITS, reminders: 1 })).toStrictEqual(counts({ codeMails: mails({ sent: 1 }), reminders: mails({ sent: 1, left: 2 }) }));
    expect(mailedCodes('late@example.com')).toStrictEqual([groupVoucher(late.code)]);
    expect(await run()).toStrictEqual(counts({ reminders: mails({ sent: 2 }) }));
    await client.buyerReminder.deleteMany();
    // Each send takes 20 s here: the code mail at 0 s, a reminder at 20 s; at 40 s the budget is spent.
    const again = await refusedAtPayment({ product: 'home', lang: 'en', email: 'late@example.com' });
    clock += DAY;
    const slow: MailSetup = {
      ...mailSetup(),
      sender: {
        send: async (mail) => {
          clock += 20_000;
          await sender.send(mail);
        },
      },
    };
    expect(await run({ mail: () => slow })).toStrictEqual(counts({ codeMails: mails({ sent: 1 }), reminders: mails({ sent: 1, left: 2 }) }));
    expect(mailedCodes('late@example.com')).toStrictEqual([groupVoucher(late.code), groupVoucher(again.code)]);
    expect(await run()).toStrictEqual(counts({ reminders: mails({ sent: 2 }) }));
    expect([BUYER, OTHER, 'third@example.com'].map((email) => reminders(email).length)).toStrictEqual([2, 2, 2]);
  });

  it('tries no reminder without a mail setup; its sweeps still run', async () => {
    await ownPass(newTv());
    clock = END - 29 * DAY;
    expect(await run({ mail: noMail })).toStrictEqual(counts({ codeMails: null, reminders: null }));
    expect(await client.buyerReminder.count()).toBe(0);
    clock = END + BUYER_ENDED_KEPT_MS;
    expect(await run({ mail: noMail })).toStrictEqual(counts({ codeMails: null, reminders: null, endedRows: 1 }));
  });

  it('deletes a used pass’s row 30 days after its end, a household’s confirmed row with no licence at once, and claims past their end, each at most `sweep` a run; an unconfirmed row goes by its own sweep, 48 hours after its mail (step 87f1)', async () => {
    const orders = [await ownPass(newTv()), await ownPass(newTv(), { email: OTHER })];
    const home = toBase64Url(new Uint8Array(randomBytes(32)));
    await client.household.create({ data: { id: home, authHash: 'a'.repeat(43) } });
    await householdRow(home, 'home@example.com', 'en');
    const unconfirmed = await householdRow(home, 'unconfirmed@example.com', 'en', false);
    const claim = (stage: number, endsAt: number) => ({ owner: home, recipientHash: recipientHash('home@example.com', MAIL_SECRET), endsAt: new Date(endsAt), stage });
    await client.buyerReminder.createMany({ data: [claim(30, T0 + DAY), claim(7, T0 + DAY), claim(7, T0 + 2 * DAY)] });
    const limits = { ...DAILY_LIMITS, sweep: 1 };
    clock = T0 + DAY;
    expect(await run({}, limits)).toStrictEqual(counts({ endedRows: 1, reminderClaims: 1 }));
    expect(await client.buyerMail.count({ where: { householdId: home } })).toBe(1);
    expect(await run({}, limits)).toStrictEqual(counts({ reminderClaims: 1 }));
    expect(await run({}, limits)).toStrictEqual(counts());
    expect(await client.buyerMail.findMany({ where: { householdId: home }, select: { id: true } })).toStrictEqual([{ id: unconfirmed }]);
    clock = END + BUYER_ENDED_KEPT_MS - 1;
    expect(await run({}, limits)).toStrictEqual(counts({ reminderClaims: 1, unconfirmedRows: 1 }));
    clock += 1;
    expect(await run({}, limits)).toStrictEqual(counts({ endedRows: 1 }));
    expect(await run({}, limits)).toStrictEqual(counts({ endedRows: 1 }));
    expect(await client.buyerMail.count()).toBe(0);
    expect(await client.webOrder.count({ where: { id: { in: orders.map((order) => order.order) } } })).toBe(2);
  });
});

describe('the routes’ own sweeps, so that a quiet site keeps nothing past its time', () => {
  it('deletes unconfirmed subscribers, telemetry, diagnostics reports and remote codes past their time; keeps the rest', async () => {
    const at = (ms: number) => new Date(clock - ms);
    const subscriber = (id: string, createdAt: Date) => ({ id, email: `${id}@example.com`, lang: 'en', confirmTokenHash: `hash-${id}`, createdAt });
    await client.subscriber.createMany({ data: [subscriber('s-old', at(SUBSCRIBE_CONFIRM_MS)), subscriber('s-new', at(SUBSCRIBE_CONFIRM_MS - 1)), { ...subscriber('s-kept', at(400 * DAY)), confirmedAt: at(399 * DAY) }] });
    const event = (receivedAt: Date) => ({ installId: 'install', kind: 'start', platform: 'webos', appVersion: '1.1.0', data: {}, at: receivedAt, receivedAt });
    await client.telemetryEvent.createMany({ data: [event(at(TELEMETRY_TTL_MS)), event(at(TELEMETRY_TTL_MS - 1))] });
    const report = (code: string, createdAt: Date) => ({ code, platform: 'tizen', appVersion: '1.1.0', report: {}, createdAt });
    await client.diagReport.createMany({ data: [report('D-OLD', at(DIAG_TTL_MS)), report('D-NEW', at(DIAG_TTL_MS - 1))] });
    const remote = (codeHash: string, expiresAt: Date) => ({ codeHash, room: 'room', tvPk: 'pk', createdAt: at(DAY), expiresAt });
    await client.remoteCode.createMany({ data: [remote('r-old', at(0)), remote('r-new', at(-1))] });
    expect(await run()).toStrictEqual(counts({ subscribers: 1, telemetry: 1, diag: 1, remoteCodes: 1 }));
    expect((await client.subscriber.findMany({ select: { id: true }, orderBy: { id: 'asc' } })).map((row) => row.id)).toStrictEqual(['s-kept', 's-new']);
    expect(await client.telemetryEvent.count()).toBe(1);
    expect((await client.diagReport.findMany({ select: { code: true } })).map((row) => row.code)).toStrictEqual(['D-NEW']);
    expect((await client.remoteCode.findMany({ select: { codeHash: true } })).map((row) => row.codeHash)).toStrictEqual(['r-new']);
    expect(await run()).toStrictEqual(counts());
  });
});

describe('GET /v1/cron/daily (the route Vercel’s cron calls)', () => {
  const get = (authorization?: string): Promise<Response> =>
    dailyRouteModule.GET(new Request('http://localhost/v1/cron/daily', { headers: authorization === undefined ? {} : { authorization } }));
  const CRON = 'cron-secret-87c-made-up-for-tests';

  beforeEach(() => {
    vi.stubEnv('DATABASE_URL', url);
    vi.stubEnv('LABLO_MAIL_SECRET', MAIL_SECRET);
    vi.stubEnv('VERCEL', '');
    resetMailSetup();
  });

  afterEach(() => {
    resetMailSetup();
  });

  it('runs the job with the cron’s bearer and answers its counts, never cached', async () => {
    vi.stubEnv('CRON_SECRET', CRON);
    const unpaid = await made();
    await client.webOrder.update({ where: { id: unpaid.order }, data: { createdAt: new Date(Date.now() - ORDER_UNPAID_KEPT_MS - DAY) } });
    expect((await get()).status).toBe(401);
    expect(await client.webOrder.count()).toBe(1);
    const answer = await get(`Bearer ${CRON}`);
    expect([answer.status, answer.headers.get('cache-control')]).toStrictEqual([200, 'no-store']);
    expect(await answer.json()).toMatchObject({ unpaidOrders: 1, codesExpired: 0, buyerRows: 0 });
    expect(await client.webOrder.count()).toBe(0);
  });

  it('answers 503 without CRON_SECRET, running nothing', async () => {
    vi.stubEnv('CRON_SECRET', '');
    const unpaid = await made();
    await client.webOrder.update({ where: { id: unpaid.order }, data: { createdAt: new Date(Date.now() - ORDER_UNPAID_KEPT_MS - DAY) } });
    const answer = await get(`Bearer ${CRON}`);
    expect([answer.status, await answer.json()]).toStrictEqual([503, { error: 'unavailable' }]);
    expect(await client.webOrder.count()).toBe(1);
    expect(logged).toStrictEqual(['error: daily: CRON_SECRET is not set']);
  });
});
