import { createHash, randomBytes } from 'node:crypto';
import type { LicenceKeys } from '@lablo/crypto';
import { licenceKeys, signKeyPairFromSeed, toBase64Url } from '@lablo/crypto';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import * as dailyRouteModule from '../src/app/v1/cron/daily/route';
import { groupVoucher } from '../src/buy/format';
import type { PrismaClient } from '../src/generated/prisma/client';
import { BUYER_UNUSED_KEPT_MS, CODE_MAIL_CLAIM_MS, CODE_MAIL_RETRY_MS } from '../src/server/buyer-mail';
import type { DailyCounts, DailyDeps, DailyLimits } from '../src/server/daily';
import { DAILY_LIMITS, dailyJob } from '../src/server/daily';
import { createDb } from '../src/server/db';
import { DIAG_TTL_MS } from '../src/server/diag';
import type { LicenceDeps } from '../src/server/licence';
import { licenceRoute, paymentwallPingback, redeemLicence } from '../src/server/licence';
import type { MailSetup } from '../src/server/mail';
import { MemoryMailSender, resetMailSetup } from '../src/server/mail';
import { MemoryRateLimiter } from '../src/server/rate-limit';
import type { SaleDeps } from '../src/server/sale';
import { createOrder, ORDER_UNPAID_KEPT_MS, saleRoute, salePricesFrom } from '../src/server/sale';
import type { PaymentwallSetup } from '../src/server/stores/paymentwall';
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
const PRICES = salePricesFrom({ LABLO_WEB_PRICES: JSON.stringify({ '*': { currency: 'USD', pass: '19.99', lifetime: '49.99' } }) });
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
  return { codeMails: { sent: 0, failed: 0, none: 0, left: 0 }, codesExpired: 0, buyerRows: 0, unpaidOrders: 0, subscribers: 0, telemetry: 0, diag: 0, remoteCodes: 0, ...changes };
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

async function made(body: Record<string, unknown> = { product: 'pass', lang: 'en', email: BUYER }): Promise<Made> {
  addresses += 1;
  const request = new Request(`${ORIGIN}/v1/licence/order`, { method: 'POST', headers: { 'x-forwarded-for': `198.51.100.${addresses % 250}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const response = await saleRoute('order', (got) => createOrder(got, request), saleDeps);
  expect(response.status).toBe(201);
  return (await response.json()) as Made;
}

const PRODUCT_IDS = { pass: 'LABLO_PASS_1Y', lifetime: 'LABLO_LIFETIME' } as const;
const PAID = { pass: '19.99', lifetime: '49.99' } as const;

/** Paymentwall's signed pingback paying an order, then what it left for after its answer. */
async function pay(uid: string, product: 'pass' | 'lifetime' = 'pass'): Promise<void> {
  const values: Record<string, string> = { uid, goodsid: PRODUCT_IDS[product], slength: '', speriod: '', type: '0', ref: `ref-${uid}`, sign_version: '3', REVENUE_PAYMENT: PAID[product] };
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
async function refusedAtPayment(body: Record<string, unknown> = { product: 'pass', lang: 'en', email: BUYER }): Promise<Made> {
  const order = await made(body);
  const to = typeof body.email === 'string' ? body.email : BUYER;
  sender.refuse(to, true);
  await pay(order.order, body.product as 'pass' | 'lifetime');
  sender.refuse(to, false);
  expect(await rowOf(order.order)).toMatchObject({ mailedAt: null, mailTries: 1 });
  return order;
}

async function redeem(code: string): Promise<void> {
  const tv: LicenceKeys = licenceKeys(new Uint8Array(randomBytes(32)));
  const request = new Request(`${ORIGIN}/v1/licence/redeem`, {
    method: 'POST',
    headers: { 'x-forwarded-for': '203.0.113.7', 'content-type': 'application/json' },
    body: JSON.stringify({ tvId: tv.tvId, secret: tv.secret, platform: 'webos', appVersion: '1.1.0', code }),
  });
  expect((await redeemLicence(licenceDeps(), request)).status).toBe(200);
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
    const second = await refusedAtPayment({ product: 'lifetime', lang: 'ar', email: BUYER });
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

  it('tries no mail without a mail setup (on Vercel until step 34), so no try is counted; the sweeps still run', async () => {
    const order = await refusedAtPayment();
    const unpaid = await made({ product: 'lifetime', lang: 'fr', email: 'other@example.com' });
    clock += ORDER_UNPAID_KEPT_MS + 1;
    expect(await run({ mail: noMail })).toStrictEqual(counts({ codeMails: null, codesExpired: 1, unpaidOrders: 1 }));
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

  it('deletes a used lifetime code’s row once its mail went, in the run that mails it', async () => {
    const order = await refusedAtPayment({ product: 'lifetime', lang: 'en', email: BUYER });
    await redeem(order.code);
    sender.refuse(BUYER, true);
    clock += DAY;
    expect(await run()).toStrictEqual(counts({ codeMails: mails({ failed: 1 }) }));
    expect(await rowOf(order.order)).not.toBeNull();
    sender.refuse(BUYER, false);
    clock += DAY;
    expect(await run()).toStrictEqual(counts({ codeMails: mails({ sent: 1 }), buyerRows: 1 }));
    expect(mailedCodes()).toStrictEqual([groupVoucher(order.code)]);
    expect(await rowOf(order.order)).toBeNull();
  });

  it('deletes a used gift’s row once mailed, but keeps a used pass bought for oneself (its reminders, step 87d) and an unused gift or lifetime', async () => {
    const gift = await made({ product: 'pass', lang: 'es', email: 'gift@example.com', gift: true });
    await pay(gift.order);
    const own = await made();
    await pay(own.order);
    const unusedGift = await made({ product: 'pass', lang: 'fr', email: 'gift@example.com', gift: true });
    await pay(unusedGift.order);
    const unusedLifetime = await made({ product: 'lifetime', lang: 'en', email: BUYER });
    await pay(unusedLifetime.order, 'lifetime');
    expect([sender.sentTo('gift@example.com'), sender.sentTo(BUYER)].map((sent) => sent.length)).toStrictEqual([2, 2]);
    await redeem(gift.code);
    await redeem(own.code);
    clock += DAY;
    expect(await run()).toStrictEqual(counts({ buyerRows: 1 }));
    expect(await rowOf(gift.order)).toBeNull();
    expect([await rowOf(unusedGift.order), await rowOf(unusedLifetime.order)].map((row) => row?.sealedCode)).toStrictEqual([null, null]);
    clock = T0 + BUYER_UNUSED_KEPT_MS + 40 * DAY;
    expect(await run()).toStrictEqual(counts({ buyerRows: 2 }));
    expect(await rowOf(own.order)).not.toBeNull();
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
