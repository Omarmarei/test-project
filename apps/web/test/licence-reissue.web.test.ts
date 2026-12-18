import { createHash, randomBytes } from 'node:crypto';
import type { LicenceKeys } from '@lablo/crypto';
import { licenceKeys, signKeyPairFromSeed, toBase64Url, verifyLicenceToken } from '@lablo/crypto';
import { TERMS_VERSION } from '@lablo/protocol/legal-version';
import type { LicenceTokenDoc, WebProduct } from '@lablo/protocol';
import { licenceTokenDocSchema, licenceTokenResponseSchema, voucherCode } from '@lablo/protocol';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { leaks } from '../../../e2e/no-plaintext';
import { DEV_SEAL_ID, devOpened } from './admin-seal-dev';
import { revokeVoucher } from '../admin/licence-admin';
import type { CliIo } from '../admin/licence-cli';
import { databaseLine, runLicenceCli } from '../admin/licence-cli';
import type { PrismaClient } from '../src/generated/prisma/client';
import { createDb } from '../src/server/db';
import type { LicenceDeps } from '../src/server/licence';
import { checkLicence, licenceRoute, paymentwallPingback, redeemLicence, voucherHash, voucherReceiptHash } from '../src/server/licence';
import { MemoryRateLimiter } from '../src/server/rate-limit';
import { reissueOrderCode } from '../src/server/reissue';
import type { SaleDeps } from '../src/server/sale';
import { createOrder, saleRoute, salePricesFrom } from '../src/server/sale';
import type { PaymentwallSetup } from '../src/server/stores/paymentwall';
import { storeRefHash } from '../src/server/stores/products';

/**
 * Support's new code for a website buyer who lost theirs (RELAY step 78w3b, docs/runbooks/licence.md):
 * `pnpm licence reissue --order <id>` against a real Postgres. For a paid, unrefunded order whose
 * code no TV used, one transaction closes the code's voucher, writes a new code's voucher of the
 * same kind and points the order at it; the new code is printed once. It refuses an order unknown,
 * unpaid, refunded or whose code a TV used, and it checks again under the rows' locks, so a redeem
 * or a refund that holds them first wins. A later refund closes the new code.
 */

const url = inject('databaseUrl');
let client: PrismaClient;
let raw: pg.Client;

const T0 = Date.UTC(2026, 11, 3, 9, 0, 0);
const DAY = 86_400_000;
let clock: number;
let limiter: MemoryRateLimiter;

const PAIR = signKeyPairFromSeed(new Uint8Array(32).fill(11));
const SIGNER = { publicKey: toBase64Url(PAIR.publicKey), secretKey: PAIR.secretKey };
const SECRET = 'test-pingback-secret-78w3b';
const SETUP: PaymentwallSetup = { projectKey: 'test-project-key-78w3b', secretKey: SECRET };
const PAYMENTWALL = '216.127.71.40';
const PRICES = salePricesFrom({ LABLO_WEB_PRICES: JSON.stringify({ US: { currency: 'USD', one: '12.99', home: '24.99' } }) });
const DB_LINE = databaseLine(url);

const DRY = 'Nothing written: run again with --yes to write.';
const WOULD = 'Dry run: would replace its code with a new one; the old code would stop working.';
const REPLACED = 'Replaced its code: the old one no longer works. The new code, shown this once:';
const UNPAID = 'Refused: no payment for this order has reached Lablo, so it has no code to replace.';
const REFUNDED = 'Refused: the order was refunded, so its code stays closed.';
const USED = 'Refused: its code was used (its uses and licences are above), so a new one would be a second licence.';
/** A code no order holds, for the transaction's own calls. */
const CODE = 'M4X7Q2K9T3ZW';

const noSamsung = (): never => {
  throw new Error('no Samsung purchase here');
};

function licenceDeps(): LicenceDeps {
  return { db: () => client, limiter, rateSecret: 'r'.repeat(32), now: () => clock, signer: SIGNER, policy: null, production: false, samsung: noSamsung, paymentwall: () => SETUP };
}

/** An order given without an address never asks for the mail setup (step 87b1). */
const noMail = (): never => {
  throw new Error('no mail setup here');
};

function saleDeps(): SaleDeps {
  return { db: () => client, limiter, rateSecret: 'r'.repeat(32), now: () => clock, random: (n) => new Uint8Array(randomBytes(n)), prices: () => PRICES, offer: () => Promise.resolve(undefined), paymentwall: () => SETUP, mail: noMail };
}

let addresses = 0;
const address = (): string => `198.51.100.${++addresses % 250}`;

/** An order through the order route: its id and its code, as the buy page gets them. */
async function made(product: WebProduct): Promise<{ order: string; code: string }> {
  const request = new Request('https://lablo.example/v1/licence/order', { method: 'POST', headers: { 'x-forwarded-for': address(), 'x-vercel-ip-country': 'US', 'content-type': 'application/json' }, body: JSON.stringify({ product, lang: 'en', terms: TERMS_VERSION }) });
  const response = await saleRoute('order', (got) => createOrder(got, request), () => saleDeps());
  expect(response.status).toBe(201);
  return (await response.json()) as { order: string; code: string };
}

const PRODUCT_IDS = { one: 'LABLO_ONE', home: 'LABLO_HOME' } as const;
const PAID = { one: '12.99', home: '24.99' } as const;

/** Paymentwall's signed pingback for an order: type 0 pays it, type 2 refunds it. */
async function pingback(uid: string, product: WebProduct, ref: string, type: '0' | '2'): Promise<{ status: number; body: string }> {
  const values: Record<string, string> = { uid, goodsid: PRODUCT_IDS[product], slength: '', speriod: '', type, ref, sign_version: '3', ...(type === '0' ? { REVENUE_PAYMENT: PAID[product] } : { reason: '1' }) };
  const base = Object.keys(values)
    .sort()
    .map((name) => `${name}=${values[name]}`)
    .join('');
  const query = new URLSearchParams({ ...values, sig: createHash('sha256').update(base + SECRET, 'utf8').digest('hex') });
  const request = new Request(`https://lablo.example/v1/licence/paymentwall?${query.toString()}`, { method: 'GET', headers: { 'x-forwarded-for': PAYMENTWALL } });
  const response = await licenceRoute('paymentwall', (got) => paymentwallPingback(got, request), () => licenceDeps(), {});
  return { status: response.status, body: await response.text() };
}
const pay = (uid: string, product: WebProduct, ref: string) => pingback(uid, product, ref, '0');
const refund = (uid: string, product: WebProduct, ref: string) => pingback(uid, product, ref, '2');
const OK = { status: 200, body: 'OK' };

const newTv = (): LicenceKeys => licenceKeys(new Uint8Array(randomBytes(32)));
const APP = { platform: 'webos', appVersion: '1.1.0' };
function tvPost(path: string, body: unknown): Request {
  return new Request(`https://lablo.example/v1/licence/${path}`, { method: 'POST', headers: { 'x-forwarded-for': `203.0.113.${++addresses % 250}`, 'x-vercel-ip-country': 'US', 'content-type': 'application/json' }, body: JSON.stringify(body) });
}

async function redeem(tv: LicenceKeys, code: string): Promise<number> {
  return (await redeemLicence(licenceDeps(), tvPost('redeem', { tvId: tv.tvId, secret: tv.secret, ...APP, code }))).status;
}

async function tvState(tv: LicenceKeys): Promise<LicenceTokenDoc> {
  const response = await checkLicence(licenceDeps(), tvPost('check', { tvId: tv.tvId, secret: tv.secret, ...APP }));
  expect(response.status).toBe(200);
  const token = licenceTokenResponseSchema.parse(await response.json());
  expect(verifyLicenceToken(token, [SIGNER.publicKey])).toBe(true);
  return licenceTokenDocSchema.parse(JSON.parse(token.doc));
}

interface Ran {
  readonly status: number;
  readonly lines: string[];
  readonly errors: string[];
}

/** `pnpm licence <argv>` with the test's database, as `apps/web/admin/licence.ts` runs it. */
async function run(argv: string[]): Promise<Ran> {
  const lines: string[] = [];
  const errors: string[] = [];
  const io: CliIo = {
    out: (line) => lines.push(line),
    err: (line) => errors.push(line),
    ask: () => Promise.reject(new Error('nobody to ask')),
    now: () => clock,
    random: (n) => new Uint8Array(randomBytes(n)),
  };
  let closed = 0;
  const status = await runLicenceCli(argv, io, () => ({ url, client, close: () => Promise.resolve(void closed++) }));
  expect(closed).toBe(1);
  return { status, lines, errors };
}

/** The code a `reissue --yes` printed: the one indented line after the "shown this once" line, last. */
function newCodeOf(ran: Ran): string {
  expect(ran.status).toBe(0);
  expect(ran.lines.at(-2)).toBe(REPLACED);
  const line = ran.lines.at(-1)!;
  expect(line.startsWith('  ')).toBe(true);
  return line.slice(2);
}

const iso = (ms: number): string => new Date(ms).toISOString();
const orderRow = (id: string) => client.webOrder.findUnique({ where: { id } });

/** Every row the reissue could change, as text: "nothing written" is this unchanged. */
async function held(): Promise<string> {
  const parts: string[] = [];
  for (const table of ['WebOrder', 'Voucher', 'Licence']) parts.push(JSON.stringify((await raw.query(`SELECT * FROM "${table}" ORDER BY 1`)).rows));
  return parts.join('\n');
}

/** Waits until a statement waits on a row lock (5 s at most). */
async function untilWaiting(watcher: pg.Client): Promise<void> {
  for (let waited = 0; waited < 250; waited++) {
    const { rows } = await watcher.query(`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`);
    if ((rows as { n: number }[])[0]!.n > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('nothing waited on a lock');
}

/** Runs `hold` in a transaction on a second connection, then `meanwhile` until it waits on that transaction's locks, then commits. */
async function whileHeld<T>(hold: (held: pg.Client) => Promise<void>, meanwhile: () => Promise<T>): Promise<T> {
  const holder = new pg.Client({ connectionString: url });
  const watcher = new pg.Client({ connectionString: url });
  await holder.connect();
  await watcher.connect();
  try {
    await holder.query('BEGIN');
    await hold(holder);
    const waiting = meanwhile();
    await untilWaiting(watcher);
    await holder.query('COMMIT');
    return await waiting;
  } finally {
    await holder.end();
    await watcher.end();
  }
}

async function wipe(): Promise<void> {
  for (const table of ['WebOrder', 'Licence', 'Seat', 'Household', 'Voucher', 'Trial']) await raw.query(`DELETE FROM "${table}"`);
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
  // The pingbacks log; the CLI never does.
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => vi.restoreAllMocks());

describe('pnpm licence reissue', () => {
  it('replaces a paid code no TV used: a dry run first, then a new code printed once, the old one closed and the order pointing at the new one', async () => {
    const { order: id, code: first } = await made('home');
    expect(await pay(id, 'home', 'b78w3b-1')).toStrictEqual(OK);
    clock += DAY;
    const order = [DB_LINE, `website order ${id}: home, made ${iso(T0)}, paid ${iso(T0)}`, 'its code’s voucher: uses 0 of 1', 'its code works only on TVs in US', 'licences: 0'];
    const before = await held();
    const dry = await run(['reissue', '--order', id]);
    expect(dry).toStrictEqual({ status: 0, lines: [...order, WOULD, DRY], errors: [] });
    expect(await held()).toBe(before);

    const done = await run(['reissue', '--order', id, '--yes']);
    expect(done.errors).toStrictEqual([]);
    expect(done.lines.slice(0, -1)).toStrictEqual([...order, REPLACED]);
    const second = newCodeOf(done);
    expect(voucherCode.safeParse(second).success).toBe(true);
    expect(second).not.toBe(first);
    // The order stays paid by the same payment; only its code changed (step 94e4: what it cost stays too).
    const row = await orderRow(id);
    expect({ ...row, usd: row?.usd?.toString() ?? null }).toStrictEqual({ id, kind: 'home', codeHash: voucherHash(second), refHash: storeRefHash('b78w3b-1'), createdAt: new Date(T0), paidAt: new Date(T0), refundedAt: null, lockedTo: 'US', adminSealedCode: expect.any(String), adminSealKeyId: DEV_SEAL_ID, amount: '24.99', currency: 'USD', usd: '24.99', country: 'US', termsVersion: TERMS_VERSION, agreedAt: new Date(T0), region: null });
    // Step 94d1: the new code is sealed again, on the order and on its new voucher.
    expect(devOpened(row!.adminSealedCode)).toBe(second);
    expect(devOpened((await client.voucher.findUniqueOrThrow({ where: { codeHash: voucherHash(second) } })).sealedCode)).toBe(second);
    const vouchers = () => client.voucher.findMany({ orderBy: { createdAt: 'asc' }, select: { codeHash: true, kind: true, uses: true, maxUses: true, createdAt: true } });
    expect(await vouchers()).toStrictEqual([
      { codeHash: voucherHash(first), kind: 'home', uses: 1, maxUses: 1, createdAt: new Date(T0) },
      { codeHash: voucherHash(second), kind: 'home', uses: 0, maxUses: 1, createdAt: new Date(T0 + DAY) },
    ]);

    // Lost again: the second code is replaced the same way, and the lookup says when.
    clock += DAY;
    const again = await run(['reissue', '--order', id, '--yes']);
    expect(again.lines.slice(0, 3)).toStrictEqual([DB_LINE, `website order ${id}: home, made ${iso(T0)}, paid ${iso(T0)}`, `its code’s voucher: uses 0 of 1, reissued ${iso(T0 + DAY)}`]);
    const third = newCodeOf(again);
    expect((await vouchers()).map((row) => [row.codeHash, row.uses])).toStrictEqual([
      [voucherHash(first), 1],
      [voucherHash(second), 1],
      [voucherHash(third), 0],
    ]);

    // Only the last code licenses a TV; the replaced ones are used up for every TV.
    expect(await redeem(newTv(), first)).toBe(409);
    expect(await redeem(newTv(), second)).toBe(409);
    const tv = newTv();
    expect(await redeem(tv, third)).toBe(200);
    expect(await tvState(tv)).toMatchObject({ state: 'licensed', licence: { kind: 'home' } });
    const found = await run(['lookup', '--store', 'paymentwall', '--ref', 'b78w3b-1']);
    expect(found.lines.slice(0, 5)).toStrictEqual([DB_LINE, `website order ${id}: home, made ${iso(T0)}, paid ${iso(T0)}`, `its code’s voucher: uses 1 of 1, reissued ${iso(T0 + 2 * DAY)}`, 'its code works only on TVs in US', 'licences: 1']);

    // Each new code is printed once, by its reissue; no row and no other output holds a code.
    const others = [dry, found, { ...done, lines: done.lines.slice(0, -1) }, { ...again, lines: again.lines.slice(0, -1) }];
    expect(leaks(others.flatMap((ran) => [...ran.lines, ...ran.errors]).join('\n'), [first, second, third])).toStrictEqual([]);
    expect(leaks(done.lines.join('\n'), [first, second, third])).toStrictEqual([second]);
    expect(leaks(await held(), [first, second, third])).toStrictEqual([]);
    expect(await held()).toContain(voucherHash(third));
  });

  it('keeps the order’s kind: a One order’s new code gives a One, which covers the TV that typed it', async () => {
    const { order: id } = await made('one');
    await pay(id, 'one', 'b78w3b-one');
    const code = newCodeOf(await run(['reissue', '--order', id, '--yes']));
    expect(await client.voucher.findUnique({ where: { codeHash: voucherHash(code) }, select: { kind: true, maxUses: true } })).toStrictEqual({ kind: 'one', maxUses: 1 });
    const tv = newTv();
    expect(await redeem(tv, code)).toBe(200);
    const licence = await client.licence.findFirstOrThrow({ select: { kind: true, until: true, voucherHash: true, coveredTvIdHash: true } });
    expect(licence).toStrictEqual({ kind: 'one', until: null, voucherHash: voucherHash(code), coveredTvIdHash: tv.tvIdHash });
    expect(await tvState(tv)).toMatchObject({ state: 'licensed', licence: { kind: 'one' } });
  });

  it('keeps a code locked to its country (step 90e): the lookup says so, and the new code too redeems only on a TV there', async () => {
    const { order: id } = await made('home');
    // (As an order from Egypt, `sale.web.test.ts`'s.)
    await client.webOrder.update({ where: { id }, data: { lockedTo: 'EG' } });
    await pay(id, 'home', 'b90e-reissue');
    const done = await run(['reissue', '--order', id, '--yes']);
    expect(done.lines.slice(1, 4)).toStrictEqual([`website order ${id}: home, made ${iso(T0)}, paid ${iso(T0)}`, 'its code’s voucher: uses 0 of 1', 'its code works only on TVs in EG']);
    const code = newCodeOf(done);
    const from = (country: string, tv: LicenceKeys): Request => {
      const request = tvPost('redeem', { tvId: tv.tvId, secret: tv.secret, ...APP, code });
      request.headers.set('x-vercel-ip-country', country);
      return request;
    };
    expect((await redeemLicence(licenceDeps(), from('SA', newTv()))).status).toBe(403);
    expect((await redeemLicence(licenceDeps(), from('EG', newTv()))).status).toBe(200);
  });

  it('leaves a later refund to close the new code, and to refund the licence it gave', async () => {
    // Refunded before any TV used the new code: it is closed.
    const unused = await made('home');
    await pay(unused.order, 'home', 'b78w3b-2');
    clock += DAY;
    const unusedCode = newCodeOf(await run(['reissue', '--order', unused.order, '--yes']));
    clock += DAY;
    expect(await refund(unused.order, 'home', 'b78w3b-2')).toStrictEqual(OK);
    expect(await client.voucher.findUnique({ where: { codeHash: voucherHash(unusedCode) }, select: { uses: true, maxUses: true } })).toStrictEqual({ uses: 1, maxUses: 1 });
    expect(await redeem(newTv(), unusedCode)).toBe(409);
    expect(await redeem(newTv(), unused.code)).toBe(409);

    // Refunded after a TV used it: its licence is refunded and the TV no longer reads licensed.
    const redeemed = await made('one');
    await pay(redeemed.order, 'one', 'b78w3b-3');
    const redeemedCode = newCodeOf(await run(['reissue', '--order', redeemed.order, '--yes']));
    const tv = newTv();
    expect(await redeem(tv, redeemedCode)).toBe(200);
    expect(await tvState(tv)).toMatchObject({ state: 'licensed', licence: { kind: 'one' } });
    clock += DAY;
    expect(await refund(redeemed.order, 'one', 'b78w3b-3')).toStrictEqual(OK);
    expect(await client.licence.findMany({ select: { voucherHash: true, refundedAt: true } })).toStrictEqual([{ voucherHash: voucherHash(redeemedCode), refundedAt: new Date(clock) }]);
    expect((await tvState(tv)).state).not.toBe('licensed');

    // A refunded order gets no new code.
    const before = await held();
    expect(await run(['reissue', '--order', redeemed.order, '--yes'])).toMatchObject({ status: 1, errors: [REFUNDED] });
    expect(await held()).toBe(before);
  });

  it('refuses an unknown order, an unpaid one, a refunded one and one whose code a TV used, writing nothing even with --yes', async () => {
    const unknown = `o${'e'.repeat(32)}`;
    for (const yes of [[], ['--yes']]) expect(await run(['reissue', '--order', unknown, ...yes])).toStrictEqual({ status: 1, lines: [DB_LINE], errors: ['No such order.'] });

    const unpaid = await made('home');
    const early = await made('one');
    expect(await refund(early.order, 'one', 'b78w3b-early')).toStrictEqual(OK);
    const used = await made('home');
    await pay(used.order, 'home', 'b78w3b-used');
    const tv = newTv();
    expect(await redeem(tv, used.code)).toBe(200);
    const licence = await client.licence.findFirstOrThrow({ select: { id: true } });
    clock += DAY;
    const refunded = await made('one');
    await pay(refunded.order, 'one', 'b78w3b-refunded');
    clock += DAY;
    await refund(refunded.order, 'one', 'b78w3b-refunded');

    const cases: [string, string[], string][] = [
      [unpaid.order, [`website order ${unpaid.order}: home, made ${iso(T0)}, not paid`, 'its code’s voucher: none (no payment came)', 'its code works only on TVs in US', 'licences: 0'], UNPAID],
      [early.order, [`website order ${early.order}: one, made ${iso(T0)}, not paid, refunded ${iso(T0)}`, 'its code’s voucher: none (no payment came)', 'its code works only on TVs in US', 'licences: 0'], REFUNDED],
      [used.order, [`website order ${used.order}: home, made ${iso(T0)}, paid ${iso(T0)}`, 'its code’s voucher: uses 1 of 1', 'its code works only on TVs in US', 'licences: 1', `  licence ${licence.id}: home (voucher), given ${iso(T0)}, a TV with no household`], USED],
      [refunded.order, [`website order ${refunded.order}: one, made ${iso(T0 + DAY)}, paid ${iso(T0 + DAY)}, refunded ${iso(T0 + 2 * DAY)}`, 'its code’s voucher: uses 1 of 1, closed by the refund', 'its code works only on TVs in US', 'licences: 0'], REFUNDED],
    ];
    const before = await held();
    for (const [id, lines, refusal] of cases) {
      for (const yes of [[], ['--yes']]) expect(await run(['reissue', '--order', id, ...yes]), `${id} ${yes.join('')}`).toStrictEqual({ status: 1, lines: [DB_LINE, ...lines], errors: [refusal] });
    }
    expect(await held()).toBe(before);
    expect((await tvState(tv)).state).toBe('licensed');
  });

  it('refuses a paid code support closed by hand (`refund --voucher`), as used', async () => {
    const { order: id, code } = await made('home');
    await pay(id, 'home', 'b78w3b-closed');
    expect(await revokeVoucher(client, code, clock)).toBe(0);
    const before = await held();
    for (const yes of [[], ['--yes']]) {
      expect(await run(['reissue', '--order', id, ...yes])).toStrictEqual({
        status: 1,
        lines: [DB_LINE, `website order ${id}: home, made ${iso(T0)}, paid ${iso(T0)}`, 'its code’s voucher: uses 1 of 1', 'its code works only on TVs in US', 'licences: 0'],
        errors: [USED],
      });
    }
    expect(await held()).toBe(before);
  });
});

describe('the reissue’s transaction', () => {
  it('checks the order again under its lock: it alone refuses each case and writes nothing', async () => {
    const unpaid = await made('home');
    const refunded = await made('one');
    await pay(refunded.order, 'one', 'b78w3b-t1');
    await refund(refunded.order, 'one', 'b78w3b-t1');
    const used = await made('home');
    await pay(used.order, 'home', 'b78w3b-t2');
    expect(await redeem(newTv(), used.code)).toBe(200);
    const closed = await made('one');
    await pay(closed.order, 'one', 'b78w3b-t3');
    await revokeVoucher(client, closed.code, clock);
    const before = await held();
    expect(await reissueOrderCode(client, `o${'e'.repeat(32)}`, CODE, clock)).toBe('none');
    expect(await reissueOrderCode(client, unpaid.order, CODE, clock)).toBe('unpaid');
    expect(await reissueOrderCode(client, refunded.order, CODE, clock)).toBe('refunded');
    expect(await reissueOrderCode(client, used.order, CODE, clock)).toBe('used');
    expect(await reissueOrderCode(client, closed.order, CODE, clock)).toBe('used');
    expect(await held()).toBe(before);

    const paid = await made('one');
    await pay(paid.order, 'one', 'b78w3b-t4');
    clock += DAY;
    expect(await reissueOrderCode(client, paid.order, CODE, clock)).toBe('reissued');
    expect((await orderRow(paid.order))!.codeHash).toBe(voucherHash(CODE));
    expect(await client.voucher.findUnique({ where: { codeHash: voucherHash(CODE) }, select: { kind: true, uses: true, maxUses: true, createdAt: true } })).toStrictEqual({ kind: 'one', uses: 0, maxUses: 1, createdAt: new Date(clock) });
    expect(await client.voucher.findUnique({ where: { codeHash: voucherHash(paid.code) }, select: { uses: true } })).toStrictEqual({ uses: 1 });
  });

  it('writes nothing when the new voucher can’t be written: the old code stays good', async () => {
    const { order: id, code } = await made('home');
    await pay(id, 'home', 'b78w3b-clash');
    // A voucher row that holds the new code's hash already (60 random bits make this a test-only case).
    await client.voucher.create({ data: { codeHash: voucherHash(CODE), kind: 'lock', maxUses: 1, uses: 0 } });
    const before = await held();
    await expect(reissueOrderCode(client, id, CODE, clock)).rejects.toThrow();
    expect(await held()).toBe(before);
    expect(await redeem(newTv(), code)).toBe(200);
  });

  it('waits for a redeem that holds the code’s voucher, then refuses: the TV keeps its licence, nothing is written and no code is printed', async () => {
    const { order: id, code } = await made('home');
    await pay(id, 'home', 'b78w3b-race-1');
    const tv = newTv();
    await tvState(tv);
    const tvIdHash = ((await raw.query('SELECT "tvIdHash" FROM "Trial"')).rows as { tvIdHash: string }[])[0]!.tvIdHash;
    const codeHash = voucherHash(code);
    // Through the CLI: what it read before the transaction (no use yet) passes, and the transaction refuses.
    const ran = await whileHeld(
      async (redeeming) => {
        // A redeem in flight, as useVoucher's statement leaves it before its commit.
        await redeeming.query('UPDATE "Voucher" SET "uses" = "uses" + 1 WHERE "codeHash" = $1', [codeHash]);
        await redeeming.query(`INSERT INTO "Licence" ("tvIdHash", "kind", "store", "receiptHash", "voucherHash", "createdAt") VALUES ($1, 'home', 'voucher', $2, $3, now())`, [tvIdHash, voucherReceiptHash(codeHash, tvIdHash), codeHash]);
      },
      () => run(['reissue', '--order', id, '--yes']),
    );
    expect(ran).toStrictEqual({ status: 1, lines: [DB_LINE, `website order ${id}: home, made ${iso(T0)}, paid ${iso(T0)}`, 'its code’s voucher: uses 0 of 1', 'its code works only on TVs in US', 'licences: 0'], errors: [USED] });
    expect((await orderRow(id))!.codeHash).toBe(codeHash);
    expect(await client.voucher.count()).toBe(1);
    expect((await tvState(tv)).state).toBe('licensed');
  });

  it('waits for a refund that holds the order, then refuses as refunded', async () => {
    const { order: id, code } = await made('one');
    await pay(id, 'one', 'b78w3b-race-2');
    const outcome = await whileHeld(
      async (refunding) => {
        // The refund's statements before its commit (licence.ts's orderPingback, type 2).
        await refunding.query(`UPDATE "WebOrder" SET "refundedAt" = now() WHERE "id" = $1`, [id]);
        await refunding.query(`UPDATE "Voucher" SET "uses" = "maxUses" WHERE "codeHash" = $1`, [voucherHash(code)]);
      },
      () => reissueOrderCode(client, id, CODE, clock),
    );
    expect(outcome).toBe('refunded');
    expect((await orderRow(id))!.codeHash).toBe(voucherHash(code));
    expect(await client.voucher.count({ where: { codeHash: voucherHash(CODE) } })).toBe(0);
  });

  it('makes a refund that comes while a reissue holds the order close the new code', async () => {
    const { order: id, code } = await made('home');
    await pay(id, 'home', 'b78w3b-race-3');
    const answer = await whileHeld(
      async (reissuing) => {
        // The reissue's statements before its commit.
        await reissuing.query('SELECT "id" FROM "WebOrder" WHERE "id" = $1 FOR UPDATE', [id]);
        await reissuing.query('UPDATE "Voucher" SET "uses" = "maxUses" WHERE "codeHash" = $1 AND "uses" = 0', [voucherHash(code)]);
        await reissuing.query(`INSERT INTO "Voucher" ("codeHash", "kind", "maxUses", "uses", "createdAt") VALUES ($1, 'home', 1, 0, now())`, [voucherHash(CODE)]);
        await reissuing.query('UPDATE "WebOrder" SET "codeHash" = $2 WHERE "id" = $1', [id, voucherHash(CODE)]);
      },
      () => refund(id, 'home', 'b78w3b-race-3'),
    );
    expect(answer).toStrictEqual(OK);
    expect(await client.voucher.findUnique({ where: { codeHash: voucherHash(CODE) }, select: { uses: true, maxUses: true } })).toStrictEqual({ uses: 1, maxUses: 1 });
    expect(await redeem(newTv(), CODE)).toBe(409);
  });
});
