import { createHash, randomBytes } from 'node:crypto';
import type { LicenceKeys } from '@lablo/crypto';
import { licenceKeys, signKeyPairFromSeed, toBase64Url } from '@lablo/crypto';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import type { CliIo } from '../admin/licence-cli';
import { databaseLine, runLicenceCli } from '../admin/licence-cli';
import { TERMS_VERSION } from '@lablo/protocol/legal-version';
import { groupVoucher } from '../src/buy/format';
import type { PrismaClient } from '../src/generated/prisma/client';
import { BUYER_MAIL_LIMITS, BUYER_UNUSED_KEPT_MS, buyerStopTokenId, CODE_MAIL_WORDS } from '../src/server/buyer-mail';
import { t } from '../src/phone/catalog';
import { createDb } from '../src/server/db';
import type { LicenceDeps } from '../src/server/licence';
import { checkLicence, licenceRoute, paymentwallPingback, redeemLicence, voucherHash, voucherReceiptHash } from '../src/server/licence';
import type { LostDeps } from '../src/server/lost-code';
import { LOST_LINK_MS, LOST_WORDS, lostTokenHash, mailLostCodes, postLostCode, postLostNew } from '../src/server/lost-code';
import type { Mail, MailSetup } from '../src/server/mail';
import { MemoryMailSender } from '../src/server/mail';
import { recipientHash } from '../src/server/mail-token';
import { MemoryRateLimiter } from '../src/server/rate-limit';
import { reissueOrderCode } from '../src/server/reissue';
import type { SaleDeps } from '../src/server/sale';
import { createOrder, saleRoute, salePricesFrom } from '../src/server/sale';
import type { PaymentwallSetup } from '../src/server/stores/paymentwall';

/**
 * "Lost your code?" against a real Postgres (decision 16, RELAY step 87e1). The ask answers 202
 * before it looks anything up, whoever asks; after the answer (`deps.later`, `after()` in the
 * route) one mail tells about the address's paid, unrefunded orders: an unused code's one-time
 * link, a used code's day, a closed code. The link page's press spends the link inside the
 * reissue's transaction, so a double press makes one code and a redeem or a refund that holds
 * the rows first wins. And support's `pnpm licence forget-email`.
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
/** The work left for after an answer, as `after()` holds it. */
let pending: (() => Promise<void>)[];

const PAIR = signKeyPairFromSeed(new Uint8Array(32).fill(9));
const SIGNER = { publicKey: toBase64Url(PAIR.publicKey), secretKey: PAIR.secretKey };
const SECRET = 'test-pingback-secret-87e1';
const SETUP: PaymentwallSetup = { projectKey: 'test-project-key-87e1', secretKey: SECRET };
const MAIL_SECRET = 'mail-secret-87e1-made-up-for-the-tests';
const PAYMENTWALL = '216.127.71.40';
const PRICES = salePricesFrom({ LABLO_WEB_PRICES: JSON.stringify({ US: { currency: 'USD', one: '12.99', home: '24.99' } }) });
const BUYER = 'buyer@example.com';
const OTHER = 'other@example.com';
const ORIGIN = 'https://lablo.example';
const CODE_PATTERN = /^[0-9A-Z]{12}$/;

const mailSetup = (): MailSetup => ({ sender, secret: MAIL_SECRET, origin: null });
const noSamsung = (): never => {
  throw new Error('no Samsung purchase here');
};
const hold = (task: () => Promise<void>): void => {
  pending.push(task);
};

function licenceDeps(): LicenceDeps {
  return { db: () => client, limiter, rateSecret: 'r'.repeat(32), now: () => clock, signer: SIGNER, policy: null, production: false, samsung: noSamsung, paymentwall: () => SETUP, mail: mailSetup, later: hold };
}

function saleDeps(): SaleDeps {
  return { db: () => client, limiter, rateSecret: 'r'.repeat(32), now: () => clock, random: (n) => new Uint8Array(randomBytes(n)), prices: () => PRICES, offer: () => Promise.resolve(undefined), paymentwall: () => SETUP, mail: mailSetup };
}

function lostDeps(): LostDeps {
  return { db: () => client, limiter, rateSecret: 'r'.repeat(32), mail: mailSetup(), now: () => clock, random: (n) => new Uint8Array(randomBytes(n)), later: hold };
}

/** Runs what the answers left for after them, as `after()` does. */
async function settle(): Promise<void> {
  while (pending.length > 0) await pending.shift()!();
}

let addresses = 0;
const caller = (): string => `198.51.100.${++addresses % 250}`;

interface Made {
  readonly order: string;
  readonly code: string;
}

/** An order through the order route, given with `email` (none: no address). */
async function made(product: 'one' | 'home' = 'one', email: string | null = BUYER, gift = false): Promise<Made> {
  const body = { product, lang: 'en', ...(email === null ? {} : { email }), ...(gift ? { gift: true } : {}) };
  const request = new Request(`${ORIGIN}/v1/licence/order`, { method: 'POST', headers: { 'x-forwarded-for': caller(), 'x-vercel-ip-country': 'US', 'content-type': 'application/json' }, body: JSON.stringify({ terms: TERMS_VERSION, ...(body as object) }) });
  const response = await saleRoute('order', (got) => createOrder(got, request), () => saleDeps());
  expect(response.status).toBe(201);
  return (await response.json()) as Made;
}

const PRODUCT_IDS = { one: 'LABLO_ONE', home: 'LABLO_HOME' } as const;
const PAID = { one: '12.99', home: '24.99' } as const;

/** Paymentwall's signed pingback for an order: type 0 pays it, type 2 refunds it. */
async function pingback(uid: string, ref: string, type: '0' | '2' = '0', product: 'one' | 'home' = 'one'): Promise<string> {
  const values: Record<string, string> = { uid, goodsid: PRODUCT_IDS[product], slength: '', speriod: '', type, ref, sign_version: '3', ...(type === '0' ? { REVENUE_PAYMENT: PAID[product] } : { reason: '1' }) };
  const base = Object.keys(values)
    .sort()
    .map((name) => `${name}=${values[name]}`)
    .join('');
  const query = new URLSearchParams({ ...values, sig: createHash('sha256').update(base + SECRET, 'utf8').digest('hex') }).toString();
  const request = new Request(`${ORIGIN}/v1/licence/paymentwall?${query}`, { method: 'GET', headers: { 'x-forwarded-for': PAYMENTWALL } });
  return (await licenceRoute('paymentwall', (got) => paymentwallPingback(got, request), () => licenceDeps(), {})).text();
}

let refs = 0;
/** A paid order given with `email`; its code mail sent. */
async function paid(product: 'one' | 'home' = 'one', email: string = BUYER, gift = false): Promise<Made> {
  const order = await made(product, email, gift);
  expect(await pingback(order.order, `b87e1-${++refs}`, '0', product)).toBe('OK');
  await settle();
  return order;
}

const newTv = (): LicenceKeys => licenceKeys(new Uint8Array(randomBytes(32)));
const tvPost = (path: string, body: unknown): Request =>
  new Request(`${ORIGIN}/v1/licence/${path}`, { method: 'POST', headers: { 'x-forwarded-for': '203.0.113.7', 'x-vercel-ip-country': 'US', 'content-type': 'application/json' }, body: JSON.stringify(body) });
async function redeem(tv: LicenceKeys, code: string): Promise<number> {
  return (await redeemLicence(licenceDeps(), tvPost('redeem', { tvId: tv.tvId, secret: tv.secret, platform: 'webos', appVersion: '1.1.0', code }))).status;
}

/** A TV's first check: its `Trial` row, whose `tvIdHash` a hand-made licence needs. */
async function trialOf(tv: LicenceKeys): Promise<string> {
  expect((await checkLicence(licenceDeps(), tvPost('check', { tvId: tv.tvId, secret: tv.secret, platform: 'webos', appVersion: '1.1.0' }))).status).toBe(200);
  return ((await raw.query('SELECT "tvIdHash" FROM "Trial"')).rows as { tvIdHash: string }[])[0]!.tvIdHash;
}

interface Answer {
  readonly status: number;
  readonly headers: [string, string][];
  readonly body: unknown;
}

async function answerOf(response: Response): Promise<Answer> {
  return { status: response.status, headers: [...response.headers.entries()], body: await response.json() };
}

/** "Lost your code?" asked for `email` from `from`. */
async function ask(email: string, lang = 'en', from = caller()): Promise<Answer> {
  const request = new Request(`${ORIGIN}/v1/licence/lost`, { method: 'POST', headers: { 'x-forwarded-for': from, 'content-type': 'application/json' }, body: JSON.stringify({ email, lang }) });
  return answerOf(await postLostCode(lostDeps(), request));
}

/** The link page's button for `token`. */
async function press(token: string, from = caller()): Promise<Answer> {
  const request = new Request(`${ORIGIN}/v1/licence/lost/new?t=${encodeURIComponent(token)}`, { method: 'POST', headers: { 'x-forwarded-for': from } });
  return answerOf(await postLostNew(lostDeps(), request));
}

const LINK = /\/buy\/lost\/new\?t=([A-Za-z0-9_-]{43})&lang=([a-z]{2})$/;

/** The links' tokens in a mail, in its order. */
const tokensOf = (mail: Mail): string[] =>
  mail.text
    .split('\n')
    .map((line) => LINK.exec(line)?.[1])
    .filter((token) => token !== undefined);

const latest = (to: string = BUYER): Mail | undefined => sender.sentTo(to)[0];
const rowOf = (orderId: string) => client.buyerMail.findUnique({ where: { orderId } });

/** Asks, runs the mail, and answers the one link it carries. */
async function linkFor(email: string = BUYER): Promise<string> {
  expect((await ask(email)).status).toBe(202);
  await settle();
  const tokens = tokensOf(latest(email)!);
  expect(tokens).toHaveLength(1);
  return tokens[0]!;
}

/** Waits until `n` statements wait on a row lock (5 s at most). */
async function untilWaiting(watcher: pg.Client, n: number): Promise<void> {
  for (let waited = 0; waited < 250; waited++) {
    const { rows } = await watcher.query(`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`);
    if ((rows as { n: number }[])[0]!.n >= n) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`fewer than ${n} statements waited on a lock`);
}

/** Runs `hold` in a transaction on a second connection, then `meanwhile` until `waiters` statements wait on its locks, then commits. */
async function whileHeld<T>(holdRows: (held: pg.Client) => Promise<void>, meanwhile: () => Promise<T>, waiters = 1): Promise<T> {
  const holder = new pg.Client({ connectionString: url });
  const watcher = new pg.Client({ connectionString: url });
  await holder.connect();
  await watcher.connect();
  try {
    await holder.query('BEGIN');
    await holdRows(holder);
    const waiting = meanwhile();
    await untilWaiting(watcher, waiters);
    await holder.query('COMMIT');
    return await waiting;
  } finally {
    await holder.end();
    await watcher.end();
  }
}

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
  for (const level of ['info', 'warn', 'error'] as const) vi.spyOn(console, level).mockImplementation((...args: unknown[]) => void logged.push(args.join(' ')));
});

afterEach(() => {
  vi.restoreAllMocks();
  // Nothing an answer left behind is still to run, and no log names an address, a code or a token.
  expect(pending).toStrictEqual([]);
  for (const line of logged) expect(line).not.toMatch(/@|[A-Za-z0-9_-]{43}/);
});

describe('POST /v1/licence/lost', () => {
  it('answers 202 and {} before it reads anything, the same whoever asks', async () => {
    const unused = await paid();
    const used = await paid('home', OTHER);
    expect(await redeem(newTv(), used.code)).toBe(200);
    sender = new MemoryMailSender();
    const answers = [await ask(BUYER), await ask(OTHER), await ask('nobody@example.com'), await ask('BUYER@Example.com ')];
    for (const answer of answers) expect(answer).toStrictEqual(answers[0]);
    expect(answers[0]!.status).toBe(202);
    expect(answers[0]!.body).toStrictEqual({});
    expect(new Headers(answers[0]!.headers).get('cache-control')).toBe('no-store');
    // Nothing read, written or mailed yet: it all runs after the answer.
    expect(pending).toHaveLength(4);
    expect((await rowOf(unused.order))!.lostTokenHash).toBeNull();
    expect(sender.sentTo(BUYER)).toStrictEqual([]);
    await settle();
    // The address as typed is read as the order kept it: two mails to the buyer, one to the other, none to nobody.
    expect(sender.sentTo(BUYER)).toHaveLength(2);
    expect(sender.sentTo(OTHER)).toHaveLength(1);
    expect(sender.sentTo('nobody@example.com')).toStrictEqual([]);
  });

  it('takes an ask and a press from our own pages only (step 98d1)', async () => {
    const other = { 'x-forwarded-for': '198.51.100.240', 'content-type': 'text/plain', 'sec-fetch-site': 'cross-site' };
    const asked = await postLostCode(lostDeps(), new Request(`${ORIGIN}/v1/licence/lost`, { method: 'POST', headers: other, body: JSON.stringify({ email: BUYER, lang: 'en' }) }));
    const pressed = await postLostNew(lostDeps(), new Request(`${ORIGIN}/v1/licence/lost/new?t=x`, { method: 'POST', headers: other }));
    for (const refused of [asked, pressed]) expect([refused.status, await refused.json()]).toStrictEqual([403, { error: 'other_site' }]);
  });

  it('refuses a malformed body with 400, and the eleventh ask in an hour from one caller with 429', async () => {
    const bad = new Request(`${ORIGIN}/v1/licence/lost`, { method: 'POST', headers: { 'x-forwarded-for': '198.51.100.251', 'content-type': 'application/json' }, body: JSON.stringify({ email: 'not an address', lang: 'en' }) });
    expect((await postLostCode(lostDeps(), bad)).status).toBe(400);
    const { lost } = BUYER_MAIL_LIMITS;
    expect(lost.rule).toStrictEqual({ limit: 10, windowMs: 3_600_000 });
    for (let i = 1; i < 10; i++) expect((await ask(`n${i}@example.com`, 'en', '198.51.100.251')).status).toBe(202);
    const limited = await ask('n10@example.com', 'en', '198.51.100.251');
    expect(limited.status).toBe(429);
    expect(new Headers(limited.headers).get('retry-after')).toBe('3600');
    expect((await ask('n11@example.com', 'en', '198.51.100.252')).status).toBe(202);
    clock += 3_600_000;
    expect((await ask('n12@example.com', 'en', '198.51.100.251')).status).toBe(202);
    await settle();
  });

  it('tells, newest paid first, of an unused code (a link), a used one (its day) and a closed one, in the asker’s language', async () => {
    const closed = await paid('one');
    await raw.query(`UPDATE "Voucher" SET "uses" = "maxUses" WHERE "codeHash" = $1`, [voucherHash(closed.code)]);
    clock += DAY;
    const used = await paid('home');
    clock += DAY;
    expect(await redeem(newTv(), used.code)).toBe(200);
    const usedOn = clock;
    clock += DAY;
    const unused = await paid('one', BUYER, true);
    clock += 10 * 60_000;
    expect((await ask(BUYER, 'ar')).status).toBe(202);
    await settle();
    const mail = latest()!;
    const words = LOST_WORDS.ar;
    expect(mail.subject).toBe(words.subject);
    const lines = mail.text.split('\n');
    const at = (line: string): number => lines.indexOf(line);
    expect(at(words.used.replace('{date}', new Intl.DateTimeFormat('ar-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(usedOn)))).toBeGreaterThan(0);
    const [token] = tokensOf(mail);
    expect(lines.find((line) => line.includes('/buy/lost/new'))).toBe(`${ORIGIN}/buy/lost/new?t=${token!}&lang=ar`);
    // Newest first: the unused (a gift: still told), the used, the closed.
    expect(at(`${ORIGIN}/buy/lost/new?t=${token!}&lang=ar`)).toBeLessThan(at(words.used.replace('{date}', new Intl.DateTimeFormat('ar-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(usedOn))));
    expect(at(words.closed)).toBeGreaterThan(at(lines.find((line) => line.startsWith(words.used.slice(0, 10)))!));
    // Each order's first line names its product, in the same order: the unused One, the used Home, the closed One.
    const boughtOn = words.bought.slice('{product}'.length, words.bought.indexOf('{date}'));
    expect(lines.filter((line) => line.includes(boughtOn)).map((line) => line.slice(0, line.indexOf(boughtOn)))).toStrictEqual([t('ar', 'buy.one'), t('ar', 'buy.home'), t('ar', 'buy.one')]);
    // The link's row keeps the token's hash and the time; the others keep none.
    expect(await rowOf(unused.order)).toMatchObject({ lostTokenHash: lostTokenHash(token!), lostLinkAt: new Date(clock) });
    expect((await rowOf(used.order))!.lostTokenHash).toBeNull();
    expect((await rowOf(closed.order))!.lostTokenHash).toBeNull();
    // The stop link is the newest row's.
    const stop = lines[lines.indexOf(CODE_MAIL_WORDS.ar.stop) + 1]!;
    expect(buyerStopTokenId(decodeURIComponent(new URL(stop).searchParams.get('t')!), MAIL_SECRET)).toBe((await rowOf(unused.order))!.id);
  });

  it('leaves out other addresses, unpaid and refunded orders, and an unused code past its year; tells of the newest five', async () => {
    const usedYearOld = await paid('home');
    expect(await redeem(newTv(), usedYearOld.code)).toBe(200);
    clock += 60_000;
    const yearOld = await paid('one');
    clock += BUYER_UNUSED_KEPT_MS;
    await made('one');
    const refunded = await paid('one');
    expect(await pingback(refunded.order, `b87e1-${refs}`, '2')).toBe('OK');
    await paid('one', OTHER);
    const shown: Made[] = [];
    for (let i = 0; i < 4; i++) {
      clock += 60_000;
      shown.push(await paid('one'));
    }
    expect((await ask(BUYER)).status).toBe(202);
    await settle();
    const lines = latest()!.text.split('\n');
    // Four unused codes, then the Home a TV used a year ago: five orders.
    expect(tokensOf(latest()!)).toHaveLength(4);
    expect(lines.filter((line) => line.endsWith(':') && line.includes(', bought on '))).toHaveLength(5);
    expect(lines.some((line) => line.startsWith('A TV used this code on '))).toBe(true);
    for (const order of shown) expect((await rowOf(order.order))!.lostTokenHash).not.toBeNull();
    expect((await rowOf(yearOld.order))!.lostTokenHash).toBeNull();
    // A sixth newer order pushes the oldest (the used Home) out.
    clock += 60_000;
    await paid('one');
    clock += 60_000;
    expect((await ask(BUYER)).status).toBe(202);
    await settle();
    expect(tokensOf(latest()!)).toHaveLength(5);
    expect(latest()!.text).not.toContain('A TV used this code on ');
  });

  it('leaves out an order from before decision 20 (a pass, which the site has no words for), and still tells of the rest', async () => {
    await paid('one');
    const old = await paid('home');
    await client.$executeRaw`UPDATE "WebOrder" SET "kind" = 'pass' WHERE "id" = ${old.order}`;
    expect((await ask(BUYER)).status).toBe(202);
    await settle();
    const mail = latest();
    expect(mail).toBeDefined();
    expect(tokensOf(mail!)).toHaveLength(1);
  });

  it('mails an address three times a day at most; a fourth ask mails nothing and the third mail’s link stays good', async () => {
    const order = await paid();
    await paid('one', OTHER);
    expect(BUYER_MAIL_LIMITS.lostMail.rule).toStrictEqual({ limit: 3, windowMs: 86_400_000 });
    const first = await linkFor();
    await linkFor();
    const third = await linkFor();
    expect((await ask(BUYER)).status).toBe(202);
    await settle();
    expect(sender.sentTo(BUYER).filter((mail) => mail.subject === LOST_WORDS.en.subject)).toHaveLength(3);
    expect(await linkFor(OTHER)).toMatch(/^[A-Za-z0-9_-]{43}$/);
    // A later mail's link replaces the one before.
    expect((await press(first)).status).toBe(404);
    expect((await rowOf(order.order))!.lostTokenHash).toBe(lostTokenHash(third));
    // The fourth ask didn't touch the third mail's link.
    expect((await press(third)).status).toBe(200);
    await settle();
    clock += DAY;
    expect(await linkFor()).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('never leaves a buyer without a link: 9 hours after the day’s third mail an ask mails nothing, and the third mail’s link still makes the code (step 98c1)', async () => {
    const order = await paid();
    await linkFor();
    await linkFor();
    const third = await linkFor();
    clock += 9 * 3_600_000;
    const mails = sender.sentTo(BUYER).length;
    expect((await ask(BUYER)).status).toBe(202);
    await settle();
    expect(sender.sentTo(BUYER)).toHaveLength(mails);
    const pressed = await press(third);
    expect(pressed.status).toBe(200);
    expect((await client.webOrder.findUnique({ where: { id: order.order } }))!.codeHash).toBe(voucherHash((pressed.body as { code: string }).code));
    await settle();
  });

  it('mails nothing when no order has the address, and logs a failed send by its kind only', async () => {
    expect(await mailLostCodes(lostDeps(), { email: BUYER, lang: 'en' }, ORIGIN)).toBe('none');
    await paid();
    sender.refuse(BUYER, true);
    expect(await mailLostCodes(lostDeps(), { email: BUYER, lang: 'en' }, ORIGIN)).toBe('failed');
    expect(logged).toContain('buyer mail: the lost-code mail failed (MAIL_REFUSED)');
  });
});

describe('POST /v1/licence/lost/new', () => {
  it('replaces the code: the new one shown once and mailed, the old one closed, the link spent', async () => {
    const order = await paid('one', BUYER, true);
    const token = await linkFor();
    await raw.query(`UPDATE "BuyerMail" SET "lang" = 'fr' WHERE "orderId" = $1`, [order.order]);
    clock += LOST_LINK_MS - 1;
    const pressed = await press(token);
    expect(pressed.status).toBe(200);
    const { code, product } = pressed.body as { code: string; product: string };
    expect(code).toMatch(CODE_PATTERN);
    expect(product).toBe('one');
    expect(new Headers(pressed.headers).get('cache-control')).toBe('no-store');
    // The order points at the new code; the old one is closed and the new one works once.
    expect((await client.webOrder.findUnique({ where: { id: order.order } }))!.codeHash).toBe(voucherHash(code));
    expect(await redeem(newTv(), order.code)).toBe(409);
    // The mail goes after the answer, in the row's language: a gift's, with the new code.
    expect(sender.sentTo(BUYER)[0]!.subject).toBe(LOST_WORDS.en.subject);
    await settle();
    const mail = latest()!;
    const lines = mail.text.split('\n');
    expect(lines[2]).toBe(CODE_MAIL_WORDS.fr.replaced);
    expect(lines).toContain(groupVoucher(code));
    expect(lines).toContain(t('fr', 'buy.one'));
    expect(await rowOf(order.order)).toMatchObject({ lostTokenHash: null, lostLinkAt: null, sealedCode: null });
    expect((await press(token)).status).toBe(404);
    // The new code gives the order's One, which covers the TV that typed it.
    const tv = newTv();
    expect(await redeem(tv, code)).toBe(200);
    expect(await client.licence.findFirst({ where: { voucherHash: voucherHash(code) }, select: { kind: true, tvIdHash: true, coveredTvIdHash: true } })).toStrictEqual({ kind: 'one', tvIdHash: tv.tvIdHash, coveredTvIdHash: tv.tvIdHash });
  });

  it('answers 404 for a malformed token, an unknown one, and one 24 hours old', async () => {
    await paid();
    const token = await linkFor();
    for (const bad of ['', token.slice(1), `${token}A`, `${token.slice(1)}=`]) expect((await press(bad)).status, bad).toBe(404);
    expect((await press(Buffer.from(randomBytes(32)).toString('base64url'))).status).toBe(404);
    clock += LOST_LINK_MS;
    expect(await press(token)).toMatchObject({ status: 404, body: { error: 'not_found' } });
    expect(await client.voucher.count()).toBe(1);
  });

  it('answers 404 once a refund deleted the row, and 409 for a code a TV used meanwhile', async () => {
    const refunded = await paid();
    const refundedLink = await linkFor();
    expect(await pingback(refunded.order, `b87e1-${refs}`, '2')).toBe('OK');
    expect((await press(refundedLink)).status).toBe(404);
    const used = await paid('home', OTHER);
    const usedLink = await linkFor(OTHER);
    expect(await redeem(newTv(), used.code)).toBe(200);
    expect(await press(usedLink)).toMatchObject({ status: 409, body: { error: 'conflict', reason: 'used' } });
    expect((await client.webOrder.findUnique({ where: { id: used.order } }))!.codeHash).toBe(voucherHash(used.code));
    // The press spent the link.
    expect((await press(usedLink)).status).toBe(404);
  });

  it('makes one code for a double press: the other answers 409', async () => {
    const order = await paid('home');
    const token = await linkFor();
    const both = await whileHeld(
      async (held) => {
        await held.query('SELECT "id" FROM "WebOrder" WHERE "id" = $1 FOR UPDATE', [order.order]);
      },
      () => Promise.all([press(token), press(token)]),
      2,
    );
    expect(both.map((answer) => answer.status).sort()).toStrictEqual([200, 409]);
    expect(both.find((answer) => answer.status === 409)!.body).toStrictEqual({ error: 'conflict', reason: 'used' });
    const { code, product } = both.find((answer) => answer.status === 200)!.body as { code: string; product: string };
    expect(product).toBe('home');
    expect(await client.voucher.count()).toBe(2);
    expect((await client.webOrder.findUnique({ where: { id: order.order } }))!.codeHash).toBe(voucherHash(code));
    await settle();
    expect(sender.sentTo(BUYER).filter((mail) => mail.text.includes(CODE_MAIL_WORDS.en.replaced))).toHaveLength(1);
  });

  it('waits for a redeem that holds the code’s voucher, then answers 409: the TV keeps its licence', async () => {
    const order = await paid('home');
    const token = await linkFor();
    const tvIdHash = await trialOf(newTv());
    const codeHash = voucherHash(order.code);
    const answer = await whileHeld(
      async (redeeming) => {
        // A redeem in flight, as useVoucher's statements leave it before its commit.
        await redeeming.query('UPDATE "Voucher" SET "uses" = "uses" + 1 WHERE "codeHash" = $1', [codeHash]);
        await redeeming.query(`INSERT INTO "Licence" ("tvIdHash", "kind", "store", "receiptHash", "voucherHash", "coveredTvIdHash", "createdAt") VALUES ($1, 'home', 'voucher', $2, $3, $1, now())`, [tvIdHash, voucherReceiptHash(codeHash, tvIdHash), codeHash]);
      },
      () => press(token),
    );
    expect(answer).toMatchObject({ status: 409, body: { error: 'conflict', reason: 'used' } });
    expect((await client.webOrder.findUnique({ where: { id: order.order } }))!.codeHash).toBe(codeHash);
    expect(await client.voucher.count()).toBe(1);
    expect(await client.licence.count({ where: { voucherHash: codeHash } })).toBe(1);
  });

  it('waits for a refund that holds the order, then answers 409 refunded and writes no code', async () => {
    const order = await paid();
    const token = await linkFor();
    const answer = await whileHeld(
      async (refunding) => {
        // The refund pingback's statements before its commit (licence.ts, type 2).
        await refunding.query(`UPDATE "WebOrder" SET "refundedAt" = now() WHERE "id" = $1`, [order.order]);
        await refunding.query(`UPDATE "Voucher" SET "uses" = "maxUses" WHERE "codeHash" = $1`, [voucherHash(order.code)]);
        await refunding.query(`DELETE FROM "BuyerMail" WHERE "orderId" = $1`, [order.order]);
      },
      () => press(token),
    );
    expect(answer).toMatchObject({ status: 409, body: { error: 'conflict', reason: 'refunded' } });
    expect(await client.voucher.count()).toBe(1);
    expect((await client.webOrder.findUnique({ where: { id: order.order } }))!.codeHash).toBe(voucherHash(order.code));
  });

  it('dies with support’s reissue: the row keeps no link, and pressing it answers 404', async () => {
    const order = await paid();
    const token = await linkFor();
    expect(await reissueOrderCode(client, order.order, 'M4X7Q2K9T3ZW', clock)).toBe('reissued');
    expect(await rowOf(order.order)).toMatchObject({ lostTokenHash: null, lostLinkAt: null });
    expect((await press(token)).status).toBe(404);
  });

  it('refuses the thirty-first press in an hour from one caller with 429', async () => {
    expect(BUYER_MAIL_LIMITS.lostPress.rule).toStrictEqual({ limit: 30, windowMs: 3_600_000 });
    for (let i = 0; i < 30; i++) expect((await press('x', '198.51.100.253')).status).toBe(404);
    expect((await press('x', '198.51.100.253')).status).toBe(429);
    expect((await press('x', '198.51.100.254')).status).toBe(404);
  });
});

describe('pnpm licence forget-email', () => {
  interface Ran {
    readonly status: number;
    readonly lines: string[];
    readonly errors: string[];
    readonly asked: string[];
  }

  /** `secret` null: LABLO_MAIL_SECRET unset. */
  async function run(argv: string[], typed: string, secret: string | null = MAIL_SECRET): Promise<Ran> {
    const lines: string[] = [];
    const errors: string[] = [];
    const asked: string[] = [];
    const io: CliIo = {
      out: (line) => lines.push(line),
      err: (line) => errors.push(line),
      ask: (prompt) => {
        asked.push(prompt);
        return Promise.resolve(typed);
      },
      now: () => clock,
      random: (n) => new Uint8Array(randomBytes(n)),
      mailSecret: () => secret ?? undefined,
    };
    const status = await runLicenceCli(argv, io, () => ({ url, client, close: () => Promise.resolve() }));
    return { status, lines, errors, asked };
  }

  async function claim(email: string): Promise<void> {
    await client.buyerReminder.create({ data: { owner: `owner-${email}`, recipientHash: recipientHash(email, MAIL_SECRET), endsAt: new Date(clock + 20 * DAY), stage: 30 } });
  }

  it('asks for the address, shows how many rows have it, and writes nothing without --yes', async () => {
    await paid();
    await paid('home');
    const ran = await run(['forget-email'], ' Buyer@Example.com ');
    expect(ran).toStrictEqual({
      status: 0,
      lines: [databaseLine(url), 'buyer rows with this address: 2', 'Dry run: would delete them and the reminders claimed for this address.', 'Nothing written: run again with --yes to write.'],
      errors: [],
      asked: ['Email address: '],
    });
    expect(await client.buyerMail.count()).toBe(2);
  });

  it('deletes every row with the address and its reminders’ claims, and nobody else’s', async () => {
    await paid();
    await paid('home');
    await paid('one', OTHER);
    await claim(BUYER);
    await claim(OTHER);
    const ran = await run(['forget-email', '--yes'], BUYER);
    expect(ran.status).toBe(0);
    expect(ran.lines.at(-1)).toBe('Deleted 2 buyer rows and the reminders claimed for this address.');
    expect(await client.buyerMail.count({ where: { email: BUYER } })).toBe(0);
    expect(await client.buyerMail.count({ where: { email: OTHER } })).toBe(1);
    expect(await client.buyerReminder.count()).toBe(1);
    expect(await client.buyerReminder.count({ where: { recipientHash: recipientHash(OTHER, MAIL_SECRET) } })).toBe(1);
    // The address's mails' links died with its rows.
    expect((await ask(BUYER)).status).toBe(202);
    await settle();
    expect(sender.sentTo(BUYER).filter((mail) => mail.subject === LOST_WORDS.en.subject)).toStrictEqual([]);
  });

  it('refuses a write without the site’s mail secret, an address that isn’t one, and one no row has', async () => {
    await paid();
    await claim(BUYER);
    for (const secret of [null, 'x'.repeat(31)]) {
      const ran = await run(['forget-email', '--yes'], BUYER, secret);
      expect(ran.status).toBe(1);
      expect(ran.errors).toStrictEqual(['Refused: forget-email --yes needs the site’s LABLO_MAIL_SECRET (the reminders keep the address’s keyed hash).']);
    }
    expect(await client.buyerMail.count()).toBe(1);
    expect(await client.buyerReminder.count()).toBe(1);
    expect(await run(['forget-email', '--yes'], 'not an address')).toMatchObject({ status: 1, errors: ['That isn’t an email address.'] });
    expect(await run(['forget-email', '--yes'], OTHER)).toMatchObject({ status: 1, errors: ['No buyer rows with this address.'] });
    expect(await run(['forget-email', '--yes'], BUYER, 'x'.repeat(32))).toMatchObject({ status: 0 });
    expect(await client.buyerMail.count()).toBe(0);
  });
});
