import { createHash, randomBytes } from 'node:crypto';
import type { LicenceKeys } from '@lablo/crypto';
import { TERMS_VERSION } from '@lablo/protocol/legal-version';
import { RETENTION_DAYS } from '@lablo/protocol/legal-common';
import { licenceKeys, signKeyPairFromSeed, toBase64Url } from '@lablo/crypto';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import * as dailyRouteModule from '../src/app/v1/cron/daily/route';
import { groupVoucher } from '../src/buy/format';
import type { PrismaClient } from '../src/generated/prisma/client';
import { BUYER_UNUSED_KEPT_MS, CODE_MAIL_CLAIM_MS, CODE_MAIL_RETRY_MS } from '../src/server/buyer-mail';
import type { DailyCounts, DailyDeps, DailyLimits } from '../src/server/daily';
import { DAILY_LIMITS, dailyConfig, dailyJob } from '../src/server/daily';
import { bundledConfig } from '../src/server/live-config';
import { createDb } from '../src/server/db';
import { DIAG_TTL_MS } from '../src/server/diag';
import type { LicenceDeps } from '../src/server/licence';
import { licenceRoute, newVoucherCode, paymentwallPingback, redeemLicence, TV_COUNTRY_KEEP_MS, voucherHash } from '../src/server/licence';
import type { Mail, MailSetup } from '../src/server/mail';
import { MemoryMailSender, resetMailSetup } from '../src/server/mail';
import { MAIL_DAY_CAP, MAIL_MONTH_CAP, MailMeter } from '../src/server/mail-meter';
import { recipientHash } from '../src/server/mail-token';
import { MemoryRateLimiter } from '../src/server/rate-limit';
import { MailRefusal } from '../src/server/resend-sender';
import type { SaleDeps } from '../src/server/sale';
import { createOrder, ORDER_UNPAID_KEPT_MS, saleRoute, salePricesFrom } from '../src/server/sale';
import type { SweepId } from '../src/server/record-ends';
import { END_SWEEP_IDS } from '../src/server/record-ends';
import { sealCode } from '../src/server/seal';
import { envPresent, SITE_ENV } from '../src/server/site-env';
import type { PaymentwallSetup } from '../src/server/stores/paymentwall';
import { storeRefHash } from '../src/server/stores/products';
import type { SamsungCheckout } from '../src/server/stores/samsung-dpi';
import { SamsungDpiClient } from '../src/server/stores/samsung-dpi';
import { cancelledText } from '../src/server/samsung-recheck';
import { SUBSCRIBE_CONFIRM_MS } from '../src/server/subscribe';
import { TELEMETRY_TTL_MS } from '../src/server/telemetry';
import { BACKUP_TTL_MS, backupBlobKey } from '../src/server/backup';
import { MemoryBlobStore } from '../src/server/blob-store';
import { PAIR_CODE_TTL_MS, PAIR_ROW_TTL_MS, pairBlobKey } from '../src/server/pair';
import { SYNC_TTL_MS, syncBlobKey } from '../src/server/sync';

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
let store: MemoryBlobStore;

const PAIR = signKeyPairFromSeed(new Uint8Array(32).fill(7));
const SIGNER = { publicKey: toBase64Url(PAIR.publicKey), secretKey: PAIR.secretKey };
const SECRET = 'test-pingback-secret-87c';
const SETUP: PaymentwallSetup = { projectKey: 'test-project-key-87c', secretKey: SECRET };
const MAIL_SECRET = 'mail-secret-87c-made-up-for-the-tests';
const PAYMENTWALL = '216.127.71.40';
const PRICES = salePricesFrom({ LABLO_WEB_PRICES: JSON.stringify({ US: { currency: 'USD', one: '12.99', home: '24.99' } }) });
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
  return { db: () => client, limiter, rateSecret: 'r'.repeat(32), now: () => clock, random: (n) => new Uint8Array(randomBytes(n)), prices: () => PRICES, offer: () => Promise.resolve(undefined), paymentwall: () => SETUP, mail: mailSetup };
}

const UP = { blobs: 'up', limiter: 'up' } as const;
const dailyDeps = (changes: Partial<DailyDeps> = {}): DailyDeps => ({
  db: () => client,
  mail: mailSetup,
  now: () => clock,
  services: () => Promise.resolve(UP),
  config: () => Promise.resolve(bundledConfig()),
  blobs: () => store,
  // Asked only for a Samsung licence to read again (step 94f6c).
  samsung: noSamsung,
  // The names noted for the panel (step 94h5a): none set, whatever the test process's own env holds.
  env: {},
  ...changes,
});
const run = (changes: Partial<DailyDeps> = {}, limits?: DailyLimits): Promise<DailyCounts> => dailyJob(dailyDeps(changes), ORIGIN, limits);

/** The mails line of a run at `clock` that saw `today` (step 94f3). */
const mailLine = (today: number | null): DailyCounts['mail'] => ({ day: new Date(clock).toISOString().slice(0, 10), today, dayCap: MAIL_DAY_CAP, monthCap: MAIL_MONTH_CAP });

/** The end sweeps' counts (legal task 12): none due but what `changes` says. */
const due = (changes: Partial<Record<SweepId, number>> = {}): DailyCounts['would'] => ({ ...Object.fromEntries(END_SWEEP_IDS.map((id) => [id, 0])), ...changes });

/** The counts of a run that did nothing but what `changes` says. */
function counts(changes: Partial<DailyCounts> = {}): DailyCounts {
  return {
    codeMails: { sent: 0, failed: 0, none: 0, left: 0 },
    mail: mailLine(null),
    services: UP,
    config: dailyConfig(bundledConfig()),
    codesExpired: 0,
    buyerRows: 0,
    reminderRows: 0,
    unpaidOrders: 0,
    subscribers: 0,
    telemetry: 0,
    telemetryTrimmed: 0,
    diag: 0,
    remoteCodes: 0,
    ended: {},
    would: due(),
    tvCountries: 0,
    backups: 0,
    syncSlots: 0,
    pairs: 0,
    samsung: { read: 0, cancelled: 0, missing: 0, left: 0 },
    // The daily totals (step 94f2): how many days depends on the days earlier tests wrote; every day due is reached.
    stats: expect.objectContaining({ left: 0, snapshots: true }) as DailyCounts['stats'],
    // The sizes depend on what other files' tests left (step 98d2).
    stored: { database: expect.any(Number) as number, telemetry: expect.any(Number) as number, blobs: expect.any(Number) as number },
    env: envPresent({}),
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
  const request = new Request(`${ORIGIN}/v1/licence/order`, { method: 'POST', headers: { 'x-forwarded-for': `198.51.100.${addresses % 250}`, 'x-vercel-ip-country': 'US', 'content-type': 'application/json' }, body: JSON.stringify({ terms: TERMS_VERSION, ...(body as object) }) });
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
    headers: { 'x-forwarded-for': '203.0.113.7', 'x-vercel-ip-country': 'US', 'content-type': 'application/json' },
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

const TABLES = ['BuyerMail', 'BuyerReminder', 'WebOrder', 'Licence', 'Seat', 'SyncSlot', 'Household', 'Voucher', 'TvCountry', 'Trial', 'Subscriber', 'TelemetryEvent', 'DiagReport', 'RemoteCode', 'Backup', 'PairSession', 'PaymentIssue'];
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
  store = new MemoryBlobStore({ now: () => clock });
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
    // Past the budget, the sweeps with blobs are not started either (step 94f5).
    expect(await run({ mail: () => slow })).toStrictEqual(counts({ codeMails: mails({ sent: 2, left: 1 }), backups: null, syncSlots: null, pairs: null, samsung: null }));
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
    expect(await run({ mail: () => ({ ...mailSetup(), sender: { send }, meter }) })).toStrictEqual(counts({ codeMails: mails({ sent: 1 }), mail: mailLine(57) }));
    expect(await run({ mail: () => ({ ...mailSetup(), meter }) })).toStrictEqual(counts({ mail: mailLine(57) }));
    clock += DAY;
    expect(await run({ mail: () => ({ ...mailSetup(), meter }) })).toStrictEqual(counts({ mail: mailLine(null) }));
  });

  it('notes the services’ status, the caps and the live config the site serves, for the panel (step 94f3)', async () => {
    const down = { blobs: 'down', limiter: 'up' } as const;
    const release = { ...bundledConfig(), source: 'release' as const, releaseId: 'rel-1' };
    const got = await run({ services: () => Promise.resolve(down), config: () => Promise.resolve(release) });
    const { doc } = bundledConfig();
    expect(got).toStrictEqual(counts({ services: down, config: { source: 'release', releaseId: 'rel-1', issuedAt: doc.issuedAt, expiresAt: doc.expiresAt, tokenKeys: doc.licence?.tokenKeys.length ?? -1 } }));
    expect(got.mail).toStrictEqual({ day: new Date(clock).toISOString().slice(0, 10), today: null, dayCap: 100, monthCap: 3000 });
    // A doc with no licence block lists no keys.
    const { licence: _gone, ...bare } = doc;
    expect(dailyConfig({ ...bundledConfig(), doc: bare }).tokenKeys).toBeNull();
    expect((await client.jobRun.findUniqueOrThrow({ where: { name: 'daily' } })).counts).toMatchObject({ services: down, config: { source: 'release', releaseId: 'rel-1' } });
  });

  it('notes which of the site’s env names are set, never a value: the panel can’t read them (step 94h5a)', async () => {
    const value = 'value-that-must-stay-here-1234567890';
    const env = { CRON_SECRET: value, LABLO_WEB_PRICES: '', LABLO_STORE_TIZEN: `https://${value}.example`, NOT_A_SITE_NAME: value };
    const got = await run({ env });
    const expected = Object.fromEntries(SITE_ENV.map((name) => [name, name === 'CRON_SECRET' || name === 'LABLO_STORE_TIZEN']));
    expect(got.env).toStrictEqual(expected);
    const stored = (await client.jobRun.findUniqueOrThrow({ where: { name: 'daily' } })).counts;
    expect(stored).toMatchObject({ env: expected });
    expect(JSON.stringify(stored)).not.toContain(value);
    expect(JSON.stringify(stored)).not.toContain('NOT_A_SITE_NAME');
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

  it('deletes a used One’s or Home’s code row once its mail went, in the run that mails it: a TV holds the code, and no other mail is due', async () => {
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

  it('deletes a used code’s row once mailed, a gift’s or one bought for oneself (a pass’s too: its reminders went with Q6), and keeps an unused gift’s or Home’s 365 days', async () => {
    const pass = await passOrder();
    await redeem(pass.code);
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
    // No mail is due about a used code any more (decision 20's Q6): its row goes once mailed, whatever its kind.
    expect(await run()).toStrictEqual(counts({ buyerRows: 3 }));
    expect([await rowOf(pass.order), await rowOf(gift.order), await rowOf(own.order)]).toStrictEqual([null, null, null]);
    expect([await rowOf(unusedGift.order), await rowOf(unusedHome.order)].map((row) => row?.sealedCode)).toStrictEqual([null, null]);
    // The unused ones go 365 days after the payment.
    clock = T0 + BUYER_UNUSED_KEPT_MS - 1;
    // The two used codes' sealed copies are past their 90 days: counted only (legal task 12).
    expect(await run()).toStrictEqual(counts({ would: due({ 'voucher-seals': 2 }) }));
    clock += 1;
    expect(await run()).toStrictEqual(counts({ buyerRows: 2, would: due({ 'voucher-seals': 2 }) }));
    expect(await client.buyerMail.count()).toBe(0);
  });

  it('keeps an unpaid order 30 days, then deletes it with its row', async () => {
    const unpaid = await made();
    clock = T0 + ORDER_UNPAID_KEPT_MS;
    // Its address is past the next text's 7 days: counted only (legal task 12).
    expect(await run()).toStrictEqual(counts({ would: due({ 'order-emails': 1 }) }));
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
    // The unpaid orders' addresses are counted, all that are left (a count has no cap), until they go with their orders.
    expect(await run({}, limits)).toStrictEqual(counts({ buyerRows: 1, unpaidOrders: 1, would: due({ 'order-emails': 1 }) }));
    expect(await client.buyerMail.count()).toBe(2);
    expect(await run({}, limits)).toStrictEqual(counts({ buyerRows: 1, unpaidOrders: 1 }));
    expect(await client.buyerMail.count()).toBe(0);
    expect(await client.webOrder.count({ where: { id: { in: unpaid.map((order) => order.order) } } })).toBe(0);
  });
});

describe('what the pass reminders left (decision 20’s Q6, step 90b4)', () => {
  it('deletes every household’s address and every reminder’s claim, confirmed or not, at most `sweep` of each a run; an order’s row stays', async () => {
    const home = toBase64Url(new Uint8Array(randomBytes(32)));
    await client.household.create({ data: { id: home, authHash: 'a'.repeat(43) } });
    const at = new Date(clock);
    await client.buyerMail.createMany({
      data: [
        { id: `b${randomBytes(16).toString('hex')}`, email: 'home@example.com', lang: 'en', householdId: home, createdAt: at, confirmedAt: at },
        { id: `b${randomBytes(16).toString('hex')}`, email: 'unconfirmed@example.com', lang: 'ar', householdId: home, createdAt: at },
      ],
    });
    const claim = (stage: number, endsAt: number) => ({ owner: home, recipientHash: recipientHash('home@example.com', MAIL_SECRET), endsAt: new Date(endsAt), stage });
    await client.buyerReminder.createMany({ data: [claim(30, T0 + 40 * DAY), claim(7, T0 + 40 * DAY)] });
    const order = await made();
    await pay(order.order);
    const limits = { ...DAILY_LIMITS, sweep: 1 };
    expect(await run({}, limits)).toStrictEqual(counts({ reminderRows: 2 }));
    expect([await client.buyerMail.count({ where: { householdId: home } }), await client.buyerReminder.count()]).toStrictEqual([1, 1]);
    expect(await run({}, limits)).toStrictEqual(counts({ reminderRows: 2 }));
    expect(await run({}, limits)).toStrictEqual(counts());
    expect([await client.buyerMail.count({ where: { householdId: home } }), await client.buyerReminder.count()]).toStrictEqual([0, 0]);
    expect(await rowOf(order.order)).not.toBeNull();
    // No mail went: the reminders are gone.
    expect(sender.sentTo('home@example.com')).toStrictEqual([]);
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

  /** A backup at `updatedAt`, an idle and a busy household's sync slots, and a pairing on each side of its hour, each with its blob. */
  async function seedBlobRows(): Promise<void> {
    const at = (ms: number) => new Date(clock - ms);
    const bytes = new Uint8Array(4);
    await raw.query(`INSERT INTO "Backup" ("lookupId", "writeTokenHash", "size", "createdAt", "updatedAt") VALUES ('b-old', 'w', 4, $1, $1), ('b-new', 'w', 4, $2, $2)`, [at(BACKUP_TTL_MS).toISOString(), at(BACKUP_TTL_MS - 1).toISOString()]);
    for (const id of ['b-old', 'b-new']) await store.put(backupBlobKey(id), bytes);
    await client.household.createMany({ data: [{ id: 'h-idle', authHash: 'i'.repeat(43) }, { id: 'h-busy', authHash: 'b'.repeat(43) }] });
    const slots = [
      { householdId: 'h-idle', slot: 's1', updatedAt: at(SYNC_TTL_MS) },
      { householdId: 'h-idle', slot: 's2', updatedAt: at(SYNC_TTL_MS + DAY) },
      // The household's latest push is younger: its old slot stays.
      { householdId: 'h-busy', slot: 's3', updatedAt: at(SYNC_TTL_MS + DAY) },
      { householdId: 'h-busy', slot: 's4', updatedAt: at(SYNC_TTL_MS - 1) },
    ];
    await client.syncSlot.createMany({ data: slots.map((slot) => ({ ...slot, rev: 1, blob: `blob-${slot.slot}`, size: 4 })) });
    for (const slot of slots) await store.put(syncBlobKey(slot.householdId, slot.slot, `blob-${slot.slot}`), bytes);
    // A pairing's row goes `PAIR_ROW_TTL_MS` after it was made: its code ended `PAIR_CODE_TTL_MS` after that.
    const pair = (id: string, made: number) => ({ id, codeHash: `code-${id}`, tvPk: 'pk', pollTokenHash: 'poll', fileId: `file-${id}`, createdAt: new Date(made), expiresAt: new Date(made + PAIR_CODE_TTL_MS) });
    await client.pairSession.createMany({ data: [pair('p-old', clock - PAIR_ROW_TTL_MS), pair('p-new', clock - PAIR_ROW_TTL_MS + 1)] });
    for (const id of ['p-old', 'p-new']) await store.put(pairBlobKey(id, `file-${id}`), bytes);
  }

  it('deletes backups, idle households’ sync slots and pairings past their time with their blobs; keeps the rest (step 94f5)', async () => {
    await seedBlobRows();
    expect(await run()).toStrictEqual(counts({ backups: 1, syncSlots: 2, pairs: 1 }));
    expect((await client.backup.findMany({ select: { lookupId: true } })).map((row) => row.lookupId)).toStrictEqual(['b-new']);
    expect((await client.syncSlot.findMany({ select: { slot: true }, orderBy: { slot: 'asc' } })).map((row) => row.slot)).toStrictEqual(['s3', 's4']);
    expect((await client.pairSession.findMany({ select: { id: true } })).map((row) => row.id)).toStrictEqual(['p-new']);
    expect(store.keys()).toStrictEqual([backupBlobKey('b-new'), pairBlobKey('p-new', 'file-p-new'), syncBlobKey('h-busy', 's3', 'blob-s3'), syncBlobKey('h-busy', 's4', 'blob-s4')].sort());
    expect(await run()).toStrictEqual(counts());
  });

  it('takes at most `blobs` backups and households a run (step 94f5)', async () => {
    await seedBlobRows();
    await raw.query(`INSERT INTO "Backup" ("lookupId", "writeTokenHash", "size", "createdAt", "updatedAt") VALUES ('b-older', 'w', 4, $1, $1)`, [new Date(clock - BACKUP_TTL_MS - DAY).toISOString()]);
    await client.household.create({ data: { id: 'h-idle2', authHash: 'j'.repeat(43) } });
    await client.syncSlot.create({ data: { householdId: 'h-idle2', slot: 's5', rev: 1, blob: 'blob-s5', size: 4, updatedAt: new Date(clock - SYNC_TTL_MS - 2 * DAY) } });
    const limits = { ...DAILY_LIMITS, blobs: 1 };
    // The oldest first: the older backup, the longer idle household.
    expect(await run({}, limits)).toStrictEqual(counts({ backups: 1, syncSlots: 1, pairs: 1 }));
    expect(await client.backup.count({ where: { lookupId: 'b-older' } })).toBe(0);
    expect(await client.syncSlot.count({ where: { householdId: 'h-idle2' } })).toBe(0);
    expect(await run({}, limits)).toStrictEqual(counts({ backups: 1, syncSlots: 2 }));
    expect(await run({}, limits)).toStrictEqual(counts());
  });

  it('takes at most `pairs` pairings a run, the oldest first, and at most `telemetryBytes` of telemetry stay (step 98d2)', async () => {
    expect([DAILY_LIMITS.pairs, DAILY_LIMITS.telemetryBytes]).toStrictEqual([200, 300_000_000]);
    const made = (i: number) => clock - PAIR_ROW_TTL_MS - i;
    await client.pairSession.createMany({
      data: [0, 1, 2].map((i) => ({ id: `p-${i}`, codeHash: `code-${i}`, tvPk: 'pk', pollTokenHash: 'poll', createdAt: new Date(made(i)), expiresAt: new Date(made(i) + PAIR_CODE_TTL_MS) })),
    });
    const event = (hoursAgo: number) => ({ installId: 'i', kind: 'crash', platform: 'webos', appVersion: '1.1.0', data: { where: 'main', stack: 'x' }, at: new Date(clock), receivedAt: new Date(clock - hoursAgo * 3_600_000) });
    await client.telemetryEvent.createMany({ data: [event(1), event(30), event(30)] });
    expect(await run({}, { ...DAILY_LIMITS, pairs: 2 })).toStrictEqual(counts({ pairs: 2 }));
    expect((await client.pairSession.findMany({ select: { id: true } })).map((row) => row.id)).toStrictEqual(['p-0']);
    // Room for one event and no more: the older hour goes.
    expect(await run({}, { ...DAILY_LIMITS, telemetryBytes: 400 })).toStrictEqual(counts({ pairs: 1, telemetryTrimmed: 2 }));
    expect((await client.telemetryEvent.findMany({})).map((row) => row.receivedAt.getTime())).toStrictEqual([clock - 3_600_000]);
  });

  it('ends well when what is stored can’t be read: it is noted as not known (step 98d2)', async () => {
    const read = (strings: TemplateStringsArray, ...values: unknown[]): Promise<unknown> =>
      strings.join('').includes('pg_database_size') ? Promise.reject(Object.assign(new Error('no size'), { code: 'P2010' })) : client.$queryRaw(strings, ...values);
    const blind = new Proxy(client, { get: (of, key) => (key === '$queryRaw' ? read : (Reflect.get(of, key) as unknown)) });
    expect(await run({ db: () => blind })).toStrictEqual(counts({ stored: null }));
    expect(logged).toStrictEqual(['error: daily: the stored sizes were not read (P2010)']);
  });

  it('ends only a sweep whose blob store fails, and starts none past `budgetMs`; the totals still run (step 94f5)', async () => {
    await seedBlobRows();
    const down = vi.spyOn(store, 'delete').mockRejectedValue(Object.assign(new Error('the store is down at https://r2.example'), { code: 'R2_DOWN' }));
    expect(await run()).toStrictEqual(counts({ backups: null, syncSlots: null, pairs: null }));
    expect(logged).toStrictEqual(['error: daily: the backups sweep failed (R2_DOWN)', 'error: daily: the sync sweep failed (R2_DOWN)', 'error: daily: the pairs sweep failed (R2_DOWN)']);
    // The backup keeps its row for the next run; sync and the pairings delete their rows first (sweepSync, sweepPairs).
    expect([await client.backup.count(), await client.syncSlot.count(), await client.pairSession.count()]).toStrictEqual([2, 2, 1]);
    expect(await client.dailyStat.count({ where: { metric: 'day.done' } })).toBeGreaterThan(0);
    down.mockRestore();
    logged.length = 0;
    expect(await run({}, { ...DAILY_LIMITS, budgetMs: 0 })).toStrictEqual(counts({ backups: null, syncSlots: null, pairs: null, samsung: null }));
    expect([await client.backup.count(), await client.pairSession.count()]).toStrictEqual([2, 1]);
    expect(await run()).toStrictEqual(counts({ backups: 1 }));
  });

  it("deletes a TV's countries not seen for the privacy text's 365 days, even when the TV checks no more; keeps the TV and its newer countries (step 94c6)", async () => {
    expect(TV_COUNTRY_KEEP_MS).toBe(RETENTION_DAYS.country * DAY);
    expect(RETENTION_DAYS.country).toBe(365);
    const at = (ms: number) => new Date(clock - ms);
    await client.trial.createMany({ data: [{ tvIdHash: 'tv-quiet', secretHash: 's1', platform: 'webos' }, { tvIdHash: 'tv-other', secretHash: 's2', platform: 'tizen' }] });
    const seen = (tvIdHash: string, country: string, lastSeen: Date) => ({ tvIdHash, country, firstSeen: at(500 * DAY), lastSeen });
    await client.tvCountry.createMany({
      data: [seen('tv-quiet', 'EG', at(TV_COUNTRY_KEEP_MS + 1)), seen('tv-quiet', 'SA', at(TV_COUNTRY_KEEP_MS)), seen('tv-other', 'AE', at(TV_COUNTRY_KEEP_MS + DAY)), seen('tv-other', 'US', at(DAY))],
    });
    // The next text's 90 days only count what is left after the 365 days' delete (legal task 12).
    expect(await run({}, { ...DAILY_LIMITS, sweep: 1 })).toStrictEqual(counts({ tvCountries: 1, would: due({ 'countries-next': 2 }) }));
    expect(await run()).toStrictEqual(counts({ tvCountries: 1, would: due({ 'countries-next': 1 }) }));
    const left = await client.tvCountry.findMany({ select: { tvIdHash: true, country: true }, orderBy: [{ tvIdHash: 'asc' }, { country: 'asc' }] });
    expect(left).toStrictEqual([{ tvIdHash: 'tv-other', country: 'US' }, { tvIdHash: 'tv-quiet', country: 'SA' }]);
    expect(await client.trial.count()).toBe(2);
    expect(await run()).toStrictEqual(counts({ would: due({ 'countries-next': 1 }) }));
  });
});

describe('Samsung’s cancellations (step 94f6c)', () => {
  /** Samsung at its exact list address, answering `cancelled` for the invoices INV-D1 and INV-D2 (or `status`); every other request refused and counted. */
  function samsungAt(state: { cancelled: boolean; status: number; lists: number; others: number }): () => SamsungCheckout {
    const send = ((input: RequestInfo | URL) => {
      if (String(input) !== 'https://checkoutapi.samsungcheckout.com/openapi/invoice/list') {
        state.others += 1;
        return Promise.reject(new Error('not Samsung’s list'));
      }
      state.lists += 1;
      const invoices = ['INV-D1', 'INV-D2'].map((id) => ({ InvoiceID: id, ItemID: 'LABLO_ONE', CancelStatus: state.cancelled, AppliedStatus: true }));
      const answer = { CPStatus: '100000', CPResult: 'EOF', InvoiceDetails: invoices };
      return Promise.resolve(new Response(JSON.stringify(answer), { status: state.status }));
    }) as typeof fetch;
    const dpi = new SamsungDpiClient({ key: 'made-up-dpi-key-94f6c', appId: '3201911019876', zone: 'PRD' }, { fetch: send });
    return () => dpi;
  }

  it('ends a cancelled sale’s licence and pushes it once (step 98c3); a Samsung failure ends only the re-read', async () => {
    await client.household.create({ data: { id: 'h-samsung', authHash: 'a' } });
    await client.trial.create({ data: { tvIdHash: 'tv-samsung', secretHash: 's', platform: 'tizen', storeCountry: 'AE' } });
    await client.licence.create({ data: { householdId: 'h-samsung', kind: 'one', store: 'samsung', receiptHash: storeRefHash('INV-D1'), coveredTvIdHash: 'tv-samsung', createdAt: new Date(clock - DAY) } });
    const state = { cancelled: false, status: 200, lists: 0, others: 0 };
    const pushed: string[] = [];
    const alert = { push: async (text: string) => void pushed.push(text) };
    const deps = { samsung: samsungAt(state), alert: () => alert };
    const cancelledPushes = () => pushed.filter((text) => text.includes('at Samsung'));
    const refunds = async () => (await client.licence.findMany({ orderBy: { id: 'asc' }, select: { refundedAt: true } })).map((row) => row.refundedAt?.getTime() ?? null);
    expect(await run(deps)).toStrictEqual(counts({ samsung: { read: 1, cancelled: 0, missing: 0, left: 0 } }));
    expect(cancelledPushes()).toStrictEqual([]);
    expect(await refunds()).toStrictEqual([null]);
    state.cancelled = true;
    expect(await run(deps)).toStrictEqual(counts({ samsung: { read: 1, cancelled: 1, missing: 0, left: 0 } }));
    expect(await client.paymentIssue.findMany({ select: { kind: true, store: true, refHash: true, householdId: true, tvIdHash: true } })).toStrictEqual([
      { kind: 'samsung_cancelled', store: 'samsung', refHash: storeRefHash('INV-D1'), householdId: 'h-samsung', tvIdHash: 'tv-samsung' },
    ]);
    expect(cancelledPushes()).toStrictEqual([cancelledText(1)]);
    expect(await refunds()).toStrictEqual([clock]);
    // Kept once: the next run reads it no more and pushes nothing again.
    expect(await run(deps)).toStrictEqual(counts());
    expect(cancelledPushes()).toHaveLength(1);
    expect([state.lists, state.others]).toStrictEqual([2, 0]);
    // A second sale, and Samsung down: the run ends with the totals, the re-read's error logged by its kind.
    await client.licence.create({ data: { householdId: 'h-samsung', kind: 'home', store: 'samsung', receiptHash: storeRefHash('INV-D2'), coveredTvIdHash: 'tv-samsung', createdAt: new Date(clock - DAY) } });
    state.status = 500;
    logged.length = 0;
    expect(await run(deps)).toStrictEqual(counts({ samsung: null }));
    expect(logged.filter((line) => line.includes('Samsung'))).toStrictEqual(['error: daily: the Samsung sweep failed (SAMSUNG_HTTP_500)']);
    expect(await client.dailyStat.count({ where: { metric: 'day.done' } })).toBeGreaterThan(0);
    expect(await refunds()).toStrictEqual([clock, null]);
    // With no push set up, a run that finds one pushes nothing and still ends its licence.
    state.status = 200;
    expect(await run({ samsung: deps.samsung })).toStrictEqual(counts({ samsung: { read: 1, cancelled: 1, missing: 0, left: 0 } }));
    expect(cancelledPushes()).toHaveLength(1);
    expect(await refunds()).toStrictEqual([clock, clock]);
    expect(await client.paymentIssue.count()).toBe(2);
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
