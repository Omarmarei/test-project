import { randomBytes } from 'node:crypto';
import type { HouseholdKeys, LicenceKeys } from '@lablo/crypto';
import { deriveHouseholdKey, householdKeys, licenceKeys, newHouseholdCode, openSeatLabel, sealSeatLabel, sha256, signKeyPairFromSeed, toBase64Url, tokenHash, utf8, verifyLicenceToken } from '@lablo/crypto';
import type { LicencePolicy, LicenceTokenDoc, SealedLabel } from '@lablo/protocol';
import { LICENCE_DEV_SEED_LABEL, STOP_NOTICE_DAYS, licenceTokenDocSchema, licenceTokenResponseSchema, seatListResponseSchema, seatRemoveRefusalSchema } from '@lablo/protocol';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { leaks } from '../../../e2e/no-plaintext';
import { setHouseholdFrozenIn, setTvBlockedIn, setWarnIn } from '../admin/blocking';
import { stopVoucherIn } from '../admin/licence-admin';
import * as checkRouteModule from '../src/app/v1/licence/check/route';
import * as householdRouteModule from '../src/app/v1/licence/household/route';
import * as redeemRouteModule from '../src/app/v1/licence/redeem/route';
import * as seatRemoveRouteModule from '../src/app/v1/licence/seat/remove/route';
import * as seatRouteModule from '../src/app/v1/licence/seat/route';
import * as seatsRouteModule from '../src/app/v1/licence/seats/route';
import type { PrismaClient } from '../src/generated/prisma/client';
import { createDb } from '../src/server/db';
import type { LicenceDeps } from '../src/server/licence';
import { checkLicence, createHousehold, joinHousehold, LICENCE_LIMITS, LICENCE_PASS_MS, listSeats, redeemLicence, removeSeat, SEAT_REMOVALS, seatRemovalsAt, startPayment, uniqueViolation, voucherHash, voucherReceiptHash } from '../src/server/licence';
import { resetLicenceSetup } from '../src/server/licence-setup';
import { resetLiveConfig } from '../src/server/live-config';
import { MemoryRateLimiter, rateKey } from '../src/server/rate-limit';
import { resetServices, services } from '../src/server/services';
import { AGREED_NOW } from './web-db';

/**
 * Redeem, the household and its seats against a real Postgres (RELAY step 71b2, ADR-016 §B, §D
 * and §F): a voucher's licence and who owns it, the household a Lablo code makes, at most five
 * seats under one row lock, the seat list and a removal, the rate limits, and "the server keeps
 * only hashes and sealed labels". The test plays the TVs with `@lablo/crypto`, as the licence
 * worker will (step 72a). The check itself is `licence.web.test.ts`'s.
 */

const url = inject('databaseUrl');
let client: PrismaClient;
let raw: pg.Client;

const T0 = Date.UTC(2026, 11, 1, 9, 0, 0);
const DAY = 86_400_000;
const WEEK = 7 * DAY;
const HOUR = 3_600_000;
let clock: number;
let limiter: MemoryRateLimiter;

const PAIR = signKeyPairFromSeed(new Uint8Array(32).fill(7));
const SIGNER = { publicKey: toBase64Url(PAIR.publicKey), secretKey: PAIR.secretKey };
const DEV_PUBLIC_KEY = toBase64Url(signKeyPairFromSeed(sha256(utf8(LICENCE_DEV_SEED_LABEL))).publicKey);

/** These routes never reach Samsung (the purchase is licence-purchase.web.test.ts's). */
const noSamsung = (): never => {
  throw new Error('no Samsung here');
};

const noPaymentwall = (): never => {
  throw new Error('no Paymentwall pingback here');
};

function deps(changes: Partial<LicenceDeps> = {}): LicenceDeps {
  return { db: () => client, limiter, rateSecret: 'r'.repeat(32), now: () => clock, signer: SIGNER, policy: null, production: false, samsung: noSamsung, paymentwall: noPaymentwall, ...changes };
}

type Rule = LicencePolicy['rules'][number];
const locked = (): LicenceDeps => deps({ policy: { rules: [{ id: 'all', match: {}, lock: true, from: T0 - DAY } satisfies Rule], trialDays: 42, graceDays: 14, tokenKeys: [SIGNER.publicKey] } });

const newTv = (): LicenceKeys => licenceKeys(new Uint8Array(randomBytes(32)));
/** A household's keys, as a TV derives them from its Lablo code (a random key stands in for scrypt's). */
const newHome = (): HouseholdKeys => householdKeys(new Uint8Array(randomBytes(32)));

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
/** A voucher code as the admin CLI will print it (step 71d): 12 random Crockford characters. */
function newCode(): string {
  return Array.from(randomBytes(12), (byte) => CROCKFORD[byte % 32]).join('');
}

/** A voucher row: only its code's hash, as the admin CLI will make it; a Home by default (a beta tester's, decision 20). */
async function voucher(code: string, maxUses = 1, kind = 'home', uses = 0): Promise<void> {
  await client.voucher.create({ data: { codeHash: voucherHash(code), kind, maxUses, uses, createdAt: new Date(T0 - DAY) } });
}

const TV_ANSWER = { cors: '*', cache: 'no-store' };
const APP = { platform: 'webos', appVersion: '1.1.0' };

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
/** A licence request from its own address (the routes' limits are low), unless one is given. */
function request(path: string, body: unknown, ip?: string): Request {
  addresses += 1;
  const headers = { 'x-forwarded-for': ip ?? `198.51.100.${addresses % 250}`, 'content-type': 'application/json' };
  return new Request(`http://localhost:3100/v1/licence/${path}`, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
}

const tvBody = (tv: LicenceKeys, app: object = APP) => ({ tvId: tv.tvId, secret: tv.secret, ...app });
const homeBody = (home: HouseholdKeys) => ({ householdId: home.householdId, auth: home.auth });
const label = (home: HouseholdKeys, text = 'Living room'): SealedLabel => sealSeatLabel(text, home.labelKey);

type Handler = (deps: LicenceDeps, request: Request) => Promise<Response>;
const call = (handler: Handler, path: string, body: unknown, d: LicenceDeps = deps(), ip?: string): Promise<Answer> => answer(handler(d, request(path, body, ip)));

const redeem = (tv: LicenceKeys, code: string, d?: LicenceDeps, ip?: string) => call(redeemLicence, 'redeem', { ...tvBody(tv), code }, d, ip);
const create = (tv: LicenceKeys, home: HouseholdKeys, text = 'Living room', d?: LicenceDeps) => call(createHousehold, 'household', { ...tvBody(tv), ...homeBody(home), label: label(home, text) }, d);
const join = (tv: LicenceKeys, home: HouseholdKeys, text = 'Bedroom', d?: LicenceDeps) => call(joinHousehold, 'seat', { ...tvBody(tv), ...homeBody(home), label: label(home, text) }, d);
const seats = (tv: LicenceKeys, home: HouseholdKeys, d?: LicenceDeps) => call(listSeats, 'seats', { tvId: tv.tvId, secret: tv.secret, ...homeBody(home) }, d);
const remove = (tv: LicenceKeys, home: HouseholdKeys, seat: string, d?: LicenceDeps) => call(removeSeat, 'seat/remove', { tvId: tv.tvId, secret: tv.secret, ...homeBody(home), seat }, d);
const check = (tv: LicenceKeys, d?: LicenceDeps) => call(checkLicence, 'check', tvBody(tv), d);

/** A 200's token: signed by `key` alone, and a doc the protocol takes. */
function tokenDoc(got: Answer, key: string = SIGNER.publicKey): LicenceTokenDoc {
  expect(got).toMatchObject({ status: 200, ...TV_ANSWER });
  const token = licenceTokenResponseSchema.parse(got.body);
  expect(verifyLicenceToken(token, [key])).toBe(true);
  return licenceTokenDocSchema.parse(JSON.parse(token.doc));
}

/** A seat list's 200, as the protocol reads it. */
function seatList(got: Answer): ReturnType<typeof seatListResponseSchema.parse>['seats'] {
  expect(got).toMatchObject({ status: 200, ...TV_ANSWER });
  return seatListResponseSchema.parse(got.body).seats;
}

const licences = () => client.licence.findMany({ orderBy: { id: 'asc' }, select: { householdId: true, tvIdHash: true, kind: true, until: true, store: true, receiptHash: true, voucherHash: true, refundedAt: true, createdAt: true } });
const seatRows = () => client.seat.findMany({ orderBy: [{ addedAt: 'asc' }, { id: 'asc' }] });

async function wipe(): Promise<void> {
  for (const table of ['Licence', 'Seat', 'PaymentStart', 'PaymentIssue', 'Household', 'Voucher', 'Trial']) await raw.query(`DELETE FROM "${table}"`);
}

/** Until a connection waits on a lock (licence-reissue.web.test.ts's). */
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
});

afterEach(() => vi.restoreAllMocks());

describe('the platform', () => {
  it('may be the desktop dev app’s `browser` outside production, on every route that answers a token', async () => {
    const tv = newTv();
    const home = newHome();
    const code = newCode();
    await voucher(code);
    const browser = { platform: 'browser', appVersion: '1.1.0' };
    expect(tokenDoc(await call(checkLicence, 'check', tvBody(tv, browser)))).toMatchObject({ state: 'exempt' });
    expect(tokenDoc(await call(redeemLicence, 'redeem', { ...tvBody(tv, browser), code }))).toMatchObject({ state: 'licensed' });
    expect(tokenDoc(await call(createHousehold, 'household', { ...tvBody(tv, browser), ...homeBody(home), label: label(home) }))).toMatchObject({ seats: 1 });
    const two = newTv();
    expect(tokenDoc(await call(joinHousehold, 'seat', { ...tvBody(two, browser), ...homeBody(home), label: label(home) }))).toMatchObject({ seats: 2 });
    expect(await client.trial.findUnique({ where: { tvIdHash: two.tvIdHash } })).toMatchObject({ platform: 'browser' });
  });

  it('is refused as `browser` in production (400), on every route that answers a token, writing nothing', async () => {
    const prod = deps({ production: true });
    const tv = newTv();
    const home = newHome();
    const code = newCode();
    await voucher(code);
    const browser = { platform: 'browser', appVersion: '1.1.0' };
    expect(await call(checkLicence, 'check', tvBody(tv, browser), prod)).toStrictEqual(refusal(400, 'bad_request'));
    expect(await call(redeemLicence, 'redeem', { ...tvBody(tv, browser), code }, prod)).toStrictEqual(refusal(400, 'bad_request'));
    expect(await call(createHousehold, 'household', { ...tvBody(tv, browser), ...homeBody(home), label: label(home) }, prod)).toStrictEqual(refusal(400, 'bad_request'));
    expect(await call(joinHousehold, 'seat', { ...tvBody(tv, browser), ...homeBody(home), label: label(home) }, prod)).toStrictEqual(refusal(400, 'bad_request'));
    expect([await client.trial.count(), await client.household.count(), await client.licence.count(), (await client.voucher.findFirst())!.uses]).toStrictEqual([0, 0, 0, 0]);
    // The TVs' own platforms go on in production.
    expect(tokenDoc(await call(checkLicence, 'check', tvBody(tv, { platform: 'tizen', appVersion: '1.1.0' }), prod))).toMatchObject({ state: 'exempt' });
  });
});

describe('a voucher', () => {
  it('gives a TV with no household a Home licence of its own: the token says licensed, the voucher counts one use', async () => {
    const tv = newTv();
    const code = newCode();
    await voucher(code, 2);
    const doc = tokenDoc(await redeem(tv, code, locked()));
    expect(doc).toStrictEqual({ v: 1, tvIdHash: tv.tvIdHash, state: 'licensed', seats: 0, serverNow: T0, expiresAt: T0 + WEEK, licence: { kind: 'home' } });
    const codeHash = toBase64Url(sha256(utf8(code)));
    expect(voucherHash(code)).toBe(codeHash);
    expect(voucherReceiptHash(codeHash, tv.tvIdHash)).toBe(toBase64Url(sha256(utf8(`${codeHash}:${tv.tvIdHash}`))));
    expect(await licences()).toStrictEqual([
      { householdId: null, tvIdHash: tv.tvIdHash, kind: 'home', until: null, store: 'voucher', receiptHash: voucherReceiptHash(codeHash, tv.tvIdHash), voucherHash: codeHash, refundedAt: null, createdAt: new Date(T0) },
    ]);
    expect(await client.voucher.findUnique({ where: { codeHash } })).toMatchObject({ uses: 1, maxUses: 2 });
    // Its next check sees it.
    clock = T0 + 100 * DAY;
    expect(tokenDoc(await check(tv, locked()))).toMatchObject({ state: 'licensed', licence: { kind: 'home' } });
  });

  it('stays the TV’s own while other TVs sit in households', async () => {
    tokenDoc(await create(newTv(), newHome()));
    const tv = newTv();
    const code = newCode();
    await voucher(code);
    tokenDoc(await redeem(tv, code));
    expect(await licences()).toMatchObject([{ householdId: null, tvIdHash: tv.tvIdHash }]);
  });

  it('lets a failure other than a unique clash through', async () => {
    const tv = newTv();
    await check(tv);
    const failing = { ...client, $queryRaw: () => Promise.reject(new Error('boom')), trial: client.trial, licence: client.licence, voucher: client.voucher } as unknown as PrismaClient;
    // The voucher's kind is read first (step 71d), so the statement runs for a known voucher.
    const code = newCode();
    await voucher(code);
    await expect(redeemLicence(deps({ db: () => failing }), request('redeem', { ...tvBody(tv), code }))).rejects.toThrow('boom');
    const lock = newCode();
    await voucher(lock, 1, 'lock');
    await expect(redeemLicence(deps({ db: () => failing }), request('redeem', { ...tvBody(tv), code: lock }))).rejects.toThrow('boom');
    expect(await client.voucher.findMany({ orderBy: { kind: 'asc' }, select: { kind: true, uses: true } })).toStrictEqual([{ kind: 'home', uses: 0 }, { kind: 'lock', uses: 0 }]);
  });

  it('registers a TV that never checked, with the platform it names', async () => {
    const tv = newTv();
    const code = newCode();
    await voucher(code);
    expect(tokenDoc(await call(redeemLicence, 'redeem', { ...tvBody(tv, { platform: 'tizen', appVersion: '1.1.0' }), code }))).toMatchObject({ state: 'licensed' });
    expect(await client.trial.findUnique({ where: { tvIdHash: tv.tvIdHash } })).toMatchObject({ secretHash: tokenHash(tv.secret), platform: 'tizen', firstSeen: new Date(T0), lockFrom: null });
  });

  it('of a pass kind gives a pass of a year from the redeem', async () => {
    const tv = newTv();
    const code = newCode();
    await voucher(code, 1, 'pass');
    expect(LICENCE_PASS_MS).toBe(365 * DAY);
    expect(tokenDoc(await redeem(tv, code))).toMatchObject({ state: 'licensed', licence: { kind: 'pass', until: T0 + 365 * DAY } });
    expect(await licences()).toMatchObject([{ kind: 'pass', until: new Date(T0 + 365 * DAY), tvIdHash: tv.tvIdHash }]);
  });

  it('gives a seated TV’s licence to its household: every TV there is licensed', async () => {
    const [tv, other] = [newTv(), newTv()];
    const home = newHome();
    tokenDoc(await create(tv, home));
    tokenDoc(await join(other, home));
    const code = newCode();
    await voucher(code);
    expect(tokenDoc(await redeem(tv, code, locked()))).toMatchObject({ state: 'licensed', seats: 2 });
    expect(await licences()).toMatchObject([{ householdId: home.householdId, tvIdHash: null, store: 'voucher' }]);
    clock = T0 + 100 * DAY;
    expect(tokenDoc(await check(other, locked()))).toMatchObject({ state: 'licensed', seats: 2, licence: { kind: 'home' }, codeLicence: { kind: 'home' } });
  });

  it('redeemed again by the same TV answers its token and uses nothing more', async () => {
    const tv = newTv();
    const code = newCode();
    await voucher(code, 3);
    tokenDoc(await redeem(tv, code));
    clock = T0 + DAY;
    expect(tokenDoc(await redeem(tv, code))).toMatchObject({ state: 'licensed', serverNow: T0 + DAY });
    expect([await client.licence.count(), (await client.voucher.findFirst())!.uses]).toStrictEqual([1, 1]);
  });

  it('is refused when unknown (404) or used up (409), writing nothing but the TV’s row', async () => {
    const [one, two] = [newTv(), newTv()];
    expect(await redeem(one, newCode())).toStrictEqual(refusal(404, 'not_found'));
    const code = newCode();
    await voucher(code);
    tokenDoc(await redeem(one, code));
    expect(await redeem(two, code)).toStrictEqual(refusal(409, 'conflict'));
    expect([await client.licence.count(), (await client.voucher.findFirst())!.uses, await client.trial.count()]).toStrictEqual([1, 1, 2]);
    // A code differing in one character is another voucher.
    expect(await redeem(two, `${code.slice(0, 11)}${code.endsWith('0') ? '1' : '0'}`)).toStrictEqual(refusal(404, 'not_found'));
  });

  it('takes as many TVs as it allows, then refuses the next', async () => {
    const code = newCode();
    await voucher(code, 3);
    const tvs = [newTv(), newTv(), newTv(), newTv()];
    for (const tv of tvs.slice(0, 3)) expect(tokenDoc(await redeem(tv, code))).toMatchObject({ state: 'licensed' });
    expect(await redeem(tvs[3]!, code)).toStrictEqual(refusal(409, 'conflict'));
    expect((await client.voucher.findFirst())!.uses).toBe(3);
    expect((await licences()).map((row) => row.tvIdHash)).toStrictEqual(tvs.slice(0, 3).map((tv) => tv.tvIdHash));
  });

  it('with one use left, taken by two TVs at once: one is licensed, the other refused', async () => {
    const code = newCode();
    await voucher(code, 2, 'home', 1);
    const [one, two] = [newTv(), newTv()];
    await check(one);
    await check(two);
    const both = await Promise.all([redeem(one, code), redeem(two, code)]);
    expect(both.map((got) => got.status).sort()).toStrictEqual([200, 409]);
    expect([await client.licence.count(), (await client.voucher.findFirst())!.uses]).toStrictEqual([1, 2]);
  });

  it('redeemed twice at once by the same TV: both answered, one licence, one use', async () => {
    const code = newCode();
    await voucher(code, 5);
    const tv = newTv();
    await check(tv);
    const both = await Promise.all([redeem(tv, code), redeem(tv, code), redeem(tv, code)]);
    expect(both.map((got) => got.status)).toStrictEqual([200, 200, 200]);
    for (const got of both) expect(tokenDoc(got)).toMatchObject({ state: 'licensed' });
    expect([await client.licence.count(), (await client.voucher.findFirst())!.uses]).toStrictEqual([1, 1]);
  });

  it('that was refunded on this TV is not given again', async () => {
    const code = newCode();
    await voucher(code, 5);
    const tv = newTv();
    tokenDoc(await redeem(tv, code));
    await client.licence.updateMany({ data: { refundedAt: new Date(T0) } });
    clock = T0 + DAY;
    // The token follows the redeem's own platform: the lock is on for tizen only.
    const tizenOnly = deps({ policy: { rules: [{ id: 'tizen', match: { platform: 'tizen' }, lock: true, from: T0 - DAY }], trialDays: 42, graceDays: 14, tokenKeys: [SIGNER.publicKey] } });
    expect(tokenDoc(await call(redeemLicence, 'redeem', { ...tvBody(tv, { platform: 'tizen', appVersion: '1.1.0' }), code }, tizenOnly))).toMatchObject({ state: 'trial' });
    expect(tokenDoc(await call(redeemLicence, 'redeem', { ...tvBody(tv, { platform: 'webos', appVersion: '1.1.0' }), code }, tizenOnly))).toMatchObject({ state: 'exempt' });
    expect([await client.licence.count(), (await client.voucher.findFirst())!.uses]).toStrictEqual([1, 1]);
  });

  it('stopped by the panel (terms 9.3) goes on 30 days from the check that tells the TV, then ends; the token says when and holds no longer', async () => {
    const code = newCode();
    await voucher(code);
    const tv = newTv();
    tokenDoc(await redeem(tv, code, locked()));
    const codeHash = voucherHash(code);
    // Stopped a day later; the TV's next check is two days after that.
    expect((await client.$transaction((tx) => stopVoucherIn(tx, codeHash, T0 + DAY, null)))).toStrictEqual({ vouchers: 1, licences: 1 });
    clock = T0 + 3 * DAY;
    const ends = clock + STOP_NOTICE_DAYS * DAY;
    expect(tokenDoc(await check(tv, locked()))).toStrictEqual({ v: 1, tvIdHash: tv.tvIdHash, state: 'licensed', seats: 0, serverNow: clock, expiresAt: clock + WEEK, licence: { kind: 'home' }, stopping: ends });
    expect(await client.licence.findFirst({ select: { stoppedAt: true, stopEnds: true, refundedAt: true } })).toStrictEqual({ stoppedAt: new Date(T0 + DAY), stopEnds: new Date(ends), refundedAt: null });
    // A later check keeps the end the first one set; the last week's token holds only until it.
    clock = ends - DAY;
    expect(tokenDoc(await check(tv, locked()))).toMatchObject({ state: 'licensed', stopping: ends, expiresAt: ends });
    // From the end it counts no longer: the TV is back on its own trial, as after a refund.
    clock = ends;
    const after = tokenDoc(await check(tv, locked()));
    expect(after).toMatchObject({ state: 'trial' });
    expect(after).not.toHaveProperty('stopping');
  });

  it('stopped on a household tells a TV only when nothing else covers it, and ends for all its TVs at once', async () => {
    const [tv, other] = [newTv(), newTv()];
    const home = newHome();
    tokenDoc(await create(tv, home));
    tokenDoc(await join(other, home));
    const code = newCode();
    await voucher(code);
    tokenDoc(await redeem(tv, code, locked()));
    // `other` also has a One of its own from another code, so the stop takes nothing from it.
    const own = newCode();
    await voucher(own, 1, 'one');
    await client.licence.create({ data: { tvIdHash: other.tvIdHash, kind: 'one', store: 'voucher', receiptHash: voucherReceiptHash(voucherHash(own), other.tvIdHash), voucherHash: voucherHash(own) } });
    await client.$transaction((tx) => stopVoucherIn(tx, voucherHash(code), T0, null));
    clock = T0 + DAY;
    const otherDoc = tokenDoc(await check(other, locked()));
    expect(otherDoc).toMatchObject({ state: 'licensed', licence: { kind: 'home' } });
    expect(otherDoc).not.toHaveProperty('stopping');
    expect((await client.licence.findFirst({ where: { voucherHash: voucherHash(code) } }))!.stopEnds).toBeNull();
    const ends = clock + STOP_NOTICE_DAYS * DAY;
    expect(tokenDoc(await check(tv, locked()))).toMatchObject({ state: 'licensed', licence: { kind: 'home' }, stopping: ends });
    clock = ends;
    // The code holds nothing now (`other`'s One is its own): the token names no code licence.
    const after = tokenDoc(await check(tv, locked()));
    expect(after).toMatchObject({ state: 'trial' });
    expect(after).not.toHaveProperty('codeLicence');
    expect(tokenDoc(await check(other, locked()))).toMatchObject({ state: 'licensed', licence: { kind: 'one' } });
  });

  it('is refused for another secret (401) and a body the protocol refuses (400)', async () => {
    const tv = newTv();
    const code = newCode();
    await voucher(code);
    await check(tv);
    const other = newTv();
    await check(other);
    expect(await call(redeemLicence, 'redeem', { ...tvBody(tv), secret: other.secret, code })).toStrictEqual(refusal(401, 'unauthorized'));
    for (const body of [{ ...tvBody(tv), code: code.toLowerCase() }, { ...tvBody(tv), code: `${code.slice(0, 4)}-${code.slice(4)}` }, { tvId: tv.tvId, secret: tv.secret, code }, 'not json']) {
      expect(await call(redeemLicence, 'redeem', body), JSON.stringify(body)).toStrictEqual(refusal(400, 'bad_request'));
    }
    expect([await client.licence.count(), (await client.voucher.findFirst())!.uses]).toStrictEqual([0, 0]);
  });
});

describe('a unique clash', () => {
  it('is read however the driver adapter wraps Postgres’s 23505', () => {
    for (const error of [{ code: '23505' }, { originalCode: '23505' }, { kind: 'UniqueConstraintViolation' }, { meta: { code: '23505' } }, { cause: { code: '23505' } }, { meta: { driverAdapterError: { cause: { originalCode: '23505' } } } }]) {
      expect([JSON.stringify(error), uniqueViolation(error)]).toStrictEqual([JSON.stringify(error), true]);
    }
    for (const error of [new Error('23505'), { code: '23514' }, { kind: 'ForeignKeyConstraintViolation' }, { cause: { code: '23503' } }, null, '23505']) {
      expect([JSON.stringify(error), uniqueViolation(error)]).toStrictEqual([JSON.stringify(error), false]);
    }
  });
});

describe('a household', () => {
  it('is made by its first TV, which takes the first seat under its sealed label', async () => {
    const tv = newTv();
    const home = newHome();
    const sealed = label(home, 'Living room');
    const doc = tokenDoc(await call(createHousehold, 'household', { ...tvBody(tv), ...homeBody(home), label: sealed }));
    expect(doc).toStrictEqual({ v: 1, tvIdHash: tv.tvIdHash, state: 'exempt', seats: 1, serverNow: T0, expiresAt: T0 + WEEK });
    expect(await client.household.findMany()).toStrictEqual([{ id: home.householdId, authHash: tokenHash(home.auth), createdAt: new Date(T0), seatRemovals: [], syncFloor: 0, frozenAt: null, frozenWhy: null, warnWhy: null, warnUntil: null, refusedJoins: 0, lastRefusedJoinAt: null, movedTo: null }]);
    const rows = await seatRows();
    expect(rows).toStrictEqual([{ id: rows[0]!.id, householdId: home.householdId, tvIdHash: tv.tvIdHash, labelNonce: sealed.nonce, labelCt: sealed.ct, addedAt: new Date(T0), seenAt: new Date(T0) }]);
    expect(rows[0]!.id).toMatch(/^[A-Za-z0-9_-]{21}[AQgw]$/);
    expect(openSeatLabel({ nonce: rows[0]!.labelNonce, ct: rows[0]!.labelCt }, home.labelKey)).toBe('Living room');
  });

  it('made again by the same TV (a lost answer) keeps one seat and takes the new label', async () => {
    const tv = newTv();
    const home = newHome();
    tokenDoc(await create(tv, home, 'Living room'));
    const first = (await seatRows())[0]!;
    clock = T0 + 60_000;
    expect(tokenDoc(await create(tv, home, 'Salon'))).toMatchObject({ seats: 1 });
    const rows = await seatRows();
    expect(rows).toMatchObject([{ id: first.id, addedAt: new Date(T0), seenAt: new Date(T0 + 60_000) }]);
    expect(openSeatLabel({ nonce: rows[0]!.labelNonce, ct: rows[0]!.labelCt }, home.labelKey)).toBe('Salon');
    expect(await client.household.findMany()).toMatchObject([{ createdAt: new Date(T0) }]);
  });

  it('made by a second TV with the same code seats it, as a join does', async () => {
    const [one, two] = [newTv(), newTv()];
    const home = newHome();
    tokenDoc(await create(one, home));
    expect(tokenDoc(await create(two, home))).toMatchObject({ seats: 2 });
    expect(await client.household.count()).toBe(1);
  });

  it('made by two TVs at once with the same code: one row, both seated', async () => {
    const [one, two] = [newTv(), newTv()];
    await check(one);
    await check(two);
    const home = newHome();
    const both = await Promise.all([create(one, home), create(two, home)]);
    expect(both.map((got) => got.status)).toStrictEqual([200, 200]);
    expect([await client.household.count(), await client.seat.count()]).toStrictEqual([1, 2]);
  });

  it('refuses another auth for a household that exists (401), on create and join, writing nothing', async () => {
    const [one, two] = [newTv(), newTv()];
    const home = newHome();
    tokenDoc(await create(one, home));
    // The auth is a stored one, for its own household.
    const theirs = newHome();
    tokenDoc(await create(newTv(), theirs));
    const thief = { ...theirs, householdId: home.householdId };
    expect(await create(two, thief)).toStrictEqual(refusal(401, 'unauthorized'));
    expect(await join(two, thief)).toStrictEqual(refusal(401, 'unauthorized'));
    expect([await client.seat.count(), (await client.household.findUnique({ where: { id: home.householdId } }))!.authHash]).toStrictEqual([2, tokenHash(home.auth)]);
  });

  it('is joined only when it exists (404)', async () => {
    const tv = newTv();
    expect(await join(tv, newHome())).toStrictEqual(refusal(404, 'not_found'));
    expect([await client.household.count(), await client.seat.count()]).toStrictEqual([0, 0]);
  });

  it('takes a TV’s own licences when it seats it: on create and on join', async () => {
    const [one, two] = [newTv(), newTv()];
    const [a, b] = [newCode(), newCode()];
    await voucher(a);
    await voucher(b);
    tokenDoc(await redeem(one, a));
    tokenDoc(await redeem(two, b));
    const home = newHome();
    tokenDoc(await create(one, home));
    expect(await licences()).toMatchObject([
      { householdId: home.householdId, tvIdHash: null },
      { householdId: null, tvIdHash: two.tvIdHash },
    ]);
    tokenDoc(await join(two, home));
    expect((await licences()).map((row) => [row.householdId, row.tvIdHash])).toStrictEqual([
      [home.householdId, null],
      [home.householdId, null],
    ]);
    // A third TV that joins is licensed by them.
    const three = newTv();
    expect(tokenDoc(await join(three, home, 'Kitchen', locked()))).toMatchObject({ state: 'licensed', seats: 3 });
  });

  it('never seats a TV that sits in another household (409)', async () => {
    const tv = newTv();
    const [home, other] = [newHome(), newHome()];
    tokenDoc(await create(tv, home));
    tokenDoc(await create(newTv(), other));
    expect(await join(tv, other)).toStrictEqual(refusal(409, 'conflict'));
    expect(await create(tv, newHome())).toStrictEqual(refusal(409, 'conflict'));
    expect((await client.seat.findUnique({ where: { tvIdHash: tv.tvIdHash } }))!.householdId).toBe(home.householdId);
    // The household that create would have made is not left behind.
    expect(await client.household.count()).toBe(2);
  });

  it('seats at most five TVs: the sixth is refused (409)', async () => {
    // Another household's seats don't count.
    const elsewhere = newHome();
    tokenDoc(await create(newTv(), elsewhere));
    tokenDoc(await join(newTv(), elsewhere));
    const home = newHome();
    const tvs = Array.from({ length: 6 }, () => newTv());
    tokenDoc(await create(tvs[0]!, home));
    for (const tv of tvs.slice(1, 5)) tokenDoc(await join(tv, home));
    expect(await join(tvs[5]!, home)).toStrictEqual(refusal(409, 'conflict'));
    expect(await create(tvs[5]!, home)).toStrictEqual(refusal(409, 'conflict'));
    expect(await client.seat.count({ where: { householdId: home.householdId } })).toBe(5);
    // A TV already seated there still changes its label.
    expect(tokenDoc(await join(tvs[2]!, home, 'Office'))).toMatchObject({ seats: 5 });
  });

  it('of four, joined by three TVs at once: one seat is given, two refused', async () => {
    const home = newHome();
    const tvs = Array.from({ length: 7 }, () => newTv());
    for (const tv of tvs) await check(tv);
    tokenDoc(await create(tvs[0]!, home));
    for (const tv of tvs.slice(1, 4)) tokenDoc(await join(tv, home));
    const three = await Promise.all(tvs.slice(4).map((tv) => join(tv, home)));
    expect(three.map((got) => got.status).sort()).toStrictEqual([200, 409, 409]);
    expect(await client.seat.count({ where: { householdId: home.householdId } })).toBe(5);
  });

  it('refuses a label sent as text, or too long once sealed (400)', async () => {
    const tv = newTv();
    const home = newHome();
    for (const sealed of ['Living room', { text: 'Living room' }, sealSeatLabel('x'.repeat(161), home.labelKey)]) {
      expect(await call(createHousehold, 'household', { ...tvBody(tv), ...homeBody(home), label: sealed })).toStrictEqual(refusal(400, 'bad_request'));
    }
    expect(await client.household.count()).toBe(0);
  });

  it('is refused for another secret (401), leaving the TV’s row', async () => {
    const tv = newTv();
    await check(tv);
    const other = newTv();
    await check(other);
    const home = newHome();
    expect(await call(createHousehold, 'household', { ...tvBody(tv), secret: other.secret, ...homeBody(home), label: label(home) })).toStrictEqual(refusal(401, 'unauthorized'));
    expect([await client.household.count(), await client.seat.count()]).toStrictEqual([0, 0]);
  });
});

describe('the seat list', () => {
  it('gives the household’s TVs in the order they came, marking the caller’s', async () => {
    const [one, two, three] = [newTv(), newTv(), newTv()];
    // Another household's seat, added first, isn't listed.
    tokenDoc(await create(newTv(), newHome()));
    clock = T0 + 1;
    const home = newHome();
    tokenDoc(await create(one, home, 'Living room'));
    clock = T0 + 1000;
    tokenDoc(await join(two, home, 'غرفة النوم'));
    clock = T0 + 2000;
    tokenDoc(await join(three, home, 'Kitchen'));
    clock = T0 + 5 * DAY;
    tokenDoc(await check(two));
    const list = seatList(await seats(two, home));
    const rows = (await seatRows()).filter((row) => row.householdId === home.householdId);
    const added = [T0 + 1, T0 + 1000, T0 + 2000];
    expect(list).toStrictEqual(
      rows.map((row, i) => ({ seat: row.id, label: { nonce: row.labelNonce, ct: row.labelCt }, addedAt: added[i], seenAt: i === 1 ? T0 + 5 * DAY : added[i], self: i === 1, covered: false })),
    );
    expect(list.map((seat) => openSeatLabel(seat.label, home.labelKey))).toStrictEqual(['Living room', 'غرفة النوم', 'Kitchen']);
  });

  it('orders seats added at the same moment by their id', async () => {
    const home = newHome();
    const tvs = [newTv(), newTv(), newTv()];
    tokenDoc(await create(tvs[0]!, home));
    for (const tv of tvs.slice(1)) tokenDoc(await join(tv, home));
    const ids = seatList(await seats(tvs[0]!, home)).map((seat) => seat.seat);
    expect(ids).toStrictEqual([...ids].sort());
  });

  it('is given to a TV with the code and no seat (none is its own), and touches no row', async () => {
    const home = newHome();
    tokenDoc(await create(newTv(), home));
    const outsider = newTv();
    await check(outsider);
    const before = await seatRows();
    expect(seatList(await seats(outsider, home)).map((seat) => seat.self)).toStrictEqual([false]);
    expect(await seatRows()).toStrictEqual(before);
  });

  it('says which TVs a licence covers, as their own checks do (step 96m1): a One covers one TV, a Home all', async () => {
    const [one, two, three] = [newTv(), newTv(), newTv()];
    const home = newHome();
    tokenDoc(await create(one, home));
    clock = T0 + 1000;
    tokenDoc(await join(two, home));
    clock = T0 + 2000;
    tokenDoc(await join(three, home));
    const covered = async (tv: LicenceKeys = one) => seatList(await seats(tv, home)).map((seat) => seat.covered);
    // A trial code: none.
    expect(await covered()).toStrictEqual([false, false, false]);
    // A One redeemed by the second TV covers it, and only it; every TV of the code reads the same list.
    const code = newCode();
    await voucher(code, 1, 'one');
    tokenDoc(await redeem(two, code));
    expect(await covered()).toStrictEqual([false, true, false]);
    expect(await covered(three)).toStrictEqual([false, true, false]);
    expect(tokenDoc(await check(two, locked()))).toMatchObject({ state: 'licensed', licence: { kind: 'one' } });
    expect(tokenDoc(await check(one, locked()))).toMatchObject({ state: 'trial' });
    // The second TV blocked: its One goes to the earliest-added TV left, as that TV's check says.
    await client.trial.update({ where: { tvIdHash: two.tvIdHash }, data: { blockedAt: new Date(T0) } });
    expect(await covered()).toStrictEqual([true, false, false]);
    expect(tokenDoc(await check(one, locked()))).toMatchObject({ state: 'licensed', licence: { kind: 'one' } });
    await client.trial.update({ where: { tvIdHash: two.tvIdHash }, data: { blockedAt: null } });
    // A Home covers every TV but none of a frozen code's.
    const homeCode = newCode();
    await voucher(homeCode);
    tokenDoc(await redeem(three, homeCode));
    expect(await covered()).toStrictEqual([true, true, true]);
    // A blocked TV is never covered, even by a Home (its check answers `blocked`).
    await client.trial.update({ where: { tvIdHash: three.tvIdHash }, data: { blockedAt: new Date(T0) } });
    expect(await covered()).toStrictEqual([true, true, false]);
    await client.trial.update({ where: { tvIdHash: three.tvIdHash }, data: { blockedAt: null } });
    await client.household.update({ where: { id: home.householdId }, data: { frozenAt: new Date(T0) } });
    expect(await covered()).toStrictEqual([false, false, false]);
  });

  it('marks a pass as covering only while it counts, in the list and in a removal’s answer', async () => {
    const [tv, other] = [newTv(), newTv()];
    const home = newHome();
    tokenDoc(await create(tv, home));
    tokenDoc(await join(other, home));
    const code = newCode();
    await voucher(code, 1, 'pass');
    tokenDoc(await redeem(tv, code));
    expect(seatList(await seats(tv, home)).map((seat) => seat.covered)).toStrictEqual([true, true]);
    clock = T0 + 366 * DAY;
    expect(seatList(await seats(tv, home)).map((seat) => seat.covered)).toStrictEqual([false, false]);
    const gone = (await client.seat.findUnique({ where: { tvIdHash: other.tvIdHash } }))!.id;
    expect(seatList(await remove(tv, home, gone)).map((seat) => seat.covered)).toStrictEqual([false]);
  });

  it('is refused to an unknown TV or another secret (401), another auth (401), and for an unknown household (404)', async () => {
    const home = newHome();
    const tv = newTv();
    tokenDoc(await create(tv, home));
    // The secret and the auth are stored ones, for their own TV and household.
    const [other, theirs] = [newTv(), newHome()];
    tokenDoc(await create(other, theirs));
    expect(await seats(newTv(), home)).toStrictEqual(refusal(401, 'unauthorized'));
    expect(await call(listSeats, 'seats', { tvId: tv.tvId, secret: other.secret, ...homeBody(home) })).toStrictEqual(refusal(401, 'unauthorized'));
    expect(await seats(tv, { ...theirs, householdId: home.householdId })).toStrictEqual(refusal(401, 'unauthorized'));
    expect(await seats(tv, newHome())).toStrictEqual(refusal(404, 'not_found'));
    // No TV row is made by a list.
    expect(await client.trial.count()).toBe(2);
  });
});

describe('a seat’s removal', () => {
  it('frees the seat and answers the list; the TV keeps its row and the household its licences', async () => {
    const [one, two] = [newTv(), newTv()];
    const home = newHome();
    tokenDoc(await create(one, home));
    tokenDoc(await join(two, home));
    const code = newCode();
    await voucher(code);
    tokenDoc(await redeem(one, code));
    const gone = (await client.seat.findUnique({ where: { tvIdHash: two.tvIdHash } }))!.id;
    clock = T0 + DAY;
    const list = seatList(await remove(one, home, gone));
    expect(list.map((seat) => [seat.self, openSeatLabel(seat.label, home.labelKey), seat.covered])).toStrictEqual([[true, 'Living room', true]]);
    expect([await client.trial.count(), await client.licence.count(), await client.household.count()]).toStrictEqual([2, 1, 1]);
    // The removed TV's next check: no seat, no licence.
    expect(tokenDoc(await check(two, locked()))).toMatchObject({ state: 'trial', seats: 0 });
    expect(tokenDoc(await check(one, locked()))).toMatchObject({ state: 'licensed', seats: 1 });
    // Step 73c: once its own trial is over, its next check locks it; the household's TV stays licensed.
    clock = T0 + 43 * DAY;
    expect(tokenDoc(await check(two, locked()))).toMatchObject({ state: 'locked', seats: 0 });
    expect(tokenDoc(await check(one, locked()))).toMatchObject({ state: 'licensed', seats: 1 });
  });

  it('may be made by a TV with the code and no seat: a dead TV’s seat, when all five are taken', async () => {
    const home = newHome();
    const tvs = Array.from({ length: 5 }, () => newTv());
    tokenDoc(await create(tvs[0]!, home));
    for (const tv of tvs.slice(1)) tokenDoc(await join(tv, home));
    const newcomer = newTv();
    expect(await join(newcomer, home)).toStrictEqual(refusal(409, 'conflict'));
    expect(seatList(await seats(newcomer, home))).toHaveLength(5);
    const dead = seatList(await seats(newcomer, home))[0]!.seat;
    expect(seatList(await remove(newcomer, home, dead))).toHaveLength(4);
    expect(tokenDoc(await join(newcomer, home))).toMatchObject({ seats: 5 });
  });

  it('of the caller’s own seat, or the last one, leaves the household for the code to join again', async () => {
    const tv = newTv();
    const home = newHome();
    tokenDoc(await create(tv, home));
    const mine = (await seatRows())[0]!.id;
    expect(seatList(await remove(tv, home, mine))).toStrictEqual([]);
    expect([await client.household.count(), await client.seat.count()]).toStrictEqual([1, 0]);
    expect(tokenDoc(await join(tv, home))).toMatchObject({ seats: 1 });
  });

  it('of a seat that isn’t there, or is another household’s, is refused (404)', async () => {
    const [tv, stranger] = [newTv(), newTv()];
    const [home, other] = [newHome(), newHome()];
    tokenDoc(await create(tv, home));
    tokenDoc(await create(stranger, other));
    const theirs = (await client.seat.findUnique({ where: { tvIdHash: stranger.tvIdHash } }))!.id;
    expect(await remove(tv, home, theirs)).toStrictEqual(refusal(404, 'not_found'));
    expect(await remove(tv, home, toBase64Url(new Uint8Array(randomBytes(16))))).toStrictEqual(refusal(404, 'not_found'));
    expect(await client.seat.count()).toBe(2);
  });

  it('is refused to an unknown TV or another secret (401), another auth (401), and for an unknown household (404)', async () => {
    const tv = newTv();
    const home = newHome();
    tokenDoc(await create(tv, home));
    const mine = (await seatRows())[0]!.id;
    // The secret and the auth are stored ones, for their own TV and household.
    const [other, theirs] = [newTv(), newHome()];
    tokenDoc(await create(other, theirs));
    expect(await remove(newTv(), home, mine)).toStrictEqual(refusal(401, 'unauthorized'));
    expect(await remove({ ...tv, secret: other.secret }, home, mine)).toStrictEqual(refusal(401, 'unauthorized'));
    expect(await remove(tv, { ...theirs, householdId: home.householdId }, mine)).toStrictEqual(refusal(401, 'unauthorized'));
    expect(await remove(tv, newHome(), mine)).toStrictEqual(refusal(404, 'not_found'));
    expect(await client.seat.count()).toBe(2);
  });
});

describe('a household’s removals (step 78x4)', () => {
  const seatOf = async (tv: LicenceKeys): Promise<string> => (await client.seat.findUniqueOrThrow({ where: { tvIdHash: tv.tvIdHash } })).id;
  const removals = async (home: HouseholdKeys): Promise<number[]> => (await client.household.findUniqueOrThrow({ where: { id: home.householdId } })).seatRemovals.map((at) => at.getTime());
  const capped = (until: number): Answer => ({ status: 409, body: { error: 'conflict', until }, ...TV_ANSWER });

  /** `owner` makes the household; `other` joins and `owner` removes it, at each of `times`. */
  async function churn(owner: LicenceKeys, other: LicenceKeys, home: HouseholdKeys, times: readonly number[]): Promise<void> {
    if ((await client.seat.findUnique({ where: { tvIdHash: owner.tvIdHash } })) === null) tokenDoc(await create(owner, home));
    for (const at of times) {
      clock = at;
      tokenDoc(await join(other, home));
      expect(seatList(await remove(owner, home, await seatOf(other)))).toHaveLength(1);
    }
  }

  it('are the ones step 78x4 sets: 5 in any 30 days', () => {
    expect(SEAT_REMOVALS).toStrictEqual({ limit: 5, windowMs: 30 * DAY });
  });

  it('are read in time order, however they were written', () => {
    const at = (day: number): Date => new Date(T0 + day * DAY);
    expect(seatRemovalsAt([at(4), at(0), at(3), at(1), at(2)], T0 + 5 * DAY)).toStrictEqual({ counted: [0, 1, 2, 3, 4].map(at), until: T0 + 30 * DAY });
    expect(seatRemovalsAt([at(4), at(-31), at(3), at(-30)], T0)).toStrictEqual({ counted: [at(3), at(4)], until: null });
    // More than the limit kept (a lower limit later): one more when all but four have aged out.
    expect(seatRemovalsAt([at(5), at(0), at(3), at(1), at(4), at(2)], T0 + 6 * DAY)).toStrictEqual({ counted: [0, 1, 2, 3, 4, 5].map(at), until: T0 + 31 * DAY });
  });

  it('are counted up to five in 30 days; the sixth is refused (409) with when one frees, writing nothing; joins never count', async () => {
    const [owner, other, newcomer] = [newTv(), newTv(), newTv()];
    const home = newHome();
    const times = [0, 1, 2, 3, 4].map((day) => T0 + day * DAY);
    await churn(owner, other, home, times);
    expect(await removals(home)).toStrictEqual(times);
    clock = T0 + 10 * DAY;
    tokenDoc(await join(other, home));
    const answered = await remove(owner, home, await seatOf(other));
    expect(answered).toStrictEqual(capped(T0 + 30 * DAY));
    expect(seatRemoveRefusalSchema.parse(answered.body)).toStrictEqual({ error: 'conflict', until: T0 + 30 * DAY });
    // The caller's own seat is no different.
    expect(await remove(owner, home, await seatOf(owner))).toStrictEqual(capped(T0 + 30 * DAY));
    expect((await seatRows()).map((row) => row.tvIdHash).sort()).toStrictEqual([owner.tvIdHash, other.tvIdHash].sort());
    expect(await removals(home)).toStrictEqual(times);
    // A join still takes a free seat.
    expect(tokenDoc(await join(newcomer, home))).toMatchObject({ seats: 3 });
  });

  it('free one as each counted removal turns 30 days old: refused a moment before, passed at that moment', async () => {
    const [owner, other] = [newTv(), newTv()];
    const home = newHome();
    await churn(owner, other, home, [0, 1, 2, 3, 4].map((day) => T0 + day * DAY));
    tokenDoc(await join(other, home));
    clock = T0 + 30 * DAY - 1;
    expect(await remove(owner, home, await seatOf(other))).toStrictEqual(capped(T0 + 30 * DAY));
    clock = T0 + 30 * DAY;
    expect(seatList(await remove(owner, home, await seatOf(other)))).toHaveLength(1);
    // Only the last 30 days are kept.
    expect(await removals(home)).toStrictEqual([1, 2, 3, 4, 30].map((day) => T0 + day * DAY));
    tokenDoc(await join(other, home));
    expect(await remove(owner, home, await seatOf(other))).toStrictEqual(capped(T0 + 31 * DAY));
    // Long after, all five are gone at once.
    clock = T0 + 90 * DAY;
    expect(seatList(await remove(owner, home, await seatOf(other)))).toHaveLength(1);
    expect(await removals(home)).toStrictEqual([T0 + 90 * DAY]);
  });

  it('count each household alone', async () => {
    const [a, b, c, d] = [newTv(), newTv(), newTv(), newTv()];
    const [first, second] = [newHome(), newHome()];
    const times = [0, 1, 2, 3, 4].map((day) => T0 + day * HOUR);
    await churn(a, b, first, times);
    await churn(c, d, second, times.slice(0, 4));
    tokenDoc(await join(b, first));
    tokenDoc(await join(d, second));
    clock = T0 + DAY;
    expect(await remove(a, first, await seatOf(b))).toStrictEqual(capped(times[0]! + 30 * DAY));
    expect(seatList(await remove(c, second, await seatOf(d)))).toHaveLength(1);
    expect(await removals(first)).toStrictEqual(times);
    expect(await removals(second)).toStrictEqual([...times.slice(0, 4), T0 + DAY]);
  });

  it('count the caller’s own seat, and nothing refused or missing', async () => {
    const [owner, other] = [newTv(), newTv()];
    const home = newHome();
    tokenDoc(await create(owner, home));
    tokenDoc(await join(other, home));
    expect(await remove(owner, home, toBase64Url(new Uint8Array(randomBytes(16))))).toStrictEqual(refusal(404, 'not_found'));
    expect(await remove(newTv(), home, await seatOf(other))).toStrictEqual(refusal(401, 'unauthorized'));
    expect(await remove(owner, { ...newHome(), householdId: home.householdId }, await seatOf(other))).toStrictEqual(refusal(401, 'unauthorized'));
    expect(await removals(home)).toStrictEqual([]);
    clock = T0 + HOUR;
    expect(seatList(await remove(owner, home, await seatOf(owner)))).toHaveLength(1);
    expect(await removals(home)).toStrictEqual([T0 + HOUR]);
  });

  it('are read under the household row’s lock: a fifth committed meanwhile refuses this one', async () => {
    const [owner, other, third] = [newTv(), newTv(), newTv()];
    const home = newHome();
    const times = [0, 1, 2, 3].map((day) => T0 + day * DAY);
    await churn(owner, other, home, times);
    tokenDoc(await join(other, home));
    tokenDoc(await join(third, home));
    clock = T0 + 5 * DAY;
    const seat = await seatOf(other);
    const answered = await whileHeld(
      async (held) => {
        await held.query('SELECT 1 FROM "Household" WHERE "id" = $1 FOR UPDATE', [home.householdId]);
        await held.query('DELETE FROM "Seat" WHERE "tvIdHash" = $1', [third.tvIdHash]);
        await held.query(`UPDATE "Household" SET "seatRemovals" = array_append("seatRemovals", $1::timestamp(3)) WHERE "id" = $2`, [new Date(T0 + 4 * DAY).toISOString().replace('Z', ''), home.householdId]);
      },
      () => remove(owner, home, seat),
    );
    expect(answered).toStrictEqual(capped(T0 + 30 * DAY));
    expect(await removals(home)).toStrictEqual([...times, T0 + 4 * DAY]);
    expect(await client.seat.count({ where: { householdId: home.householdId } })).toBe(2);
  });

  it('two at once, with four counted: one passes, the other is refused', async () => {
    const [owner, other, third, fourth] = [newTv(), newTv(), newTv(), newTv()];
    const home = newHome();
    await churn(owner, other, home, [0, 1, 2, 3].map((day) => T0 + day * DAY));
    for (const tv of [other, third, fourth]) tokenDoc(await join(tv, home));
    clock = T0 + 5 * DAY;
    const both = await Promise.all([remove(owner, home, await seatOf(third)), remove(owner, home, await seatOf(fourth))]);
    expect(both.map((got) => got.status).sort()).toStrictEqual([200, 409]);
    expect(await client.seat.count({ where: { householdId: home.householdId } })).toBe(3);
    expect(await removals(home)).toHaveLength(5);
  });
});

describe('the rate limits', () => {
  const limitedAnswer = { status: 429, body: { error: 'rate_limited' }, ...TV_ANSWER };

  it('are the ones step 71b2 sets', () => {
    expect(LICENCE_LIMITS).toMatchObject({
      redeem: { scope: 'licence-redeem', rule: { limit: 10, windowMs: 3_600_000 } },
      household: { scope: 'licence-household', rule: { limit: 30, windowMs: 600_000 } },
      seats: { scope: 'licence-seats', rule: { limit: 60, windowMs: 600_000 } },
    });
  });

  it('refuse the 11th redeem from one address in an hour, before the body is read', async () => {
    const tv = newTv();
    for (let i = 0; i < 10; i++) expect((await redeem(tv, newCode(), deps(), '192.0.2.7')).status).toBe(404);
    expect(await redeem(tv, newCode(), deps(), '192.0.2.7')).toMatchObject(limitedAnswer);
    expect(await call(redeemLicence, 'redeem', 'not json', deps(), '192.0.2.7')).toMatchObject(limitedAnswer);
    expect((await redeem(tv, newCode(), deps(), '192.0.2.8')).status).toBe(404);
    clock = T0 + 3_600_000;
    expect((await redeem(tv, newCode(), deps(), '192.0.2.7')).status).toBe(404);
  });

  it('count create, join and removal together: the 31st in 10 minutes is refused', async () => {
    const ip = '192.0.2.9';
    const home = newHome();
    const tv = newTv();
    const body = (handler: Handler, path: string, extra: object) => call(handler, path, { ...tvBody(tv), ...homeBody(home), ...extra }, deps(), ip);
    for (let i = 0; i < 10; i++) expect((await body(createHousehold, 'household', { label: label(home) })).status).toBe(200);
    for (let i = 0; i < 10; i++) expect((await body(joinHousehold, 'seat', { label: label(home) })).status).toBe(200);
    const mine = (await seatRows())[0]!.id;
    for (let i = 0; i < 10; i++) expect((await call(removeSeat, 'seat/remove', { tvId: tv.tvId, secret: tv.secret, ...homeBody(home), seat: mine }, deps(), ip)).status).toBe(i === 0 ? 200 : 404);
    expect(await body(joinHousehold, 'seat', { label: label(home) })).toMatchObject(limitedAnswer);
    // The list has its own limit.
    expect((await call(listSeats, 'seats', { tvId: tv.tvId, secret: tv.secret, ...homeBody(home) }, deps(), ip)).status).toBe(200);
  });

  it('refuse the 31st new Lablo code from one address in a day; a join, and a code that is there already, go ahead', async () => {
    const ip = '192.0.2.11';
    expect(LICENCE_LIMITS.code).toStrictEqual({ scope: 'licence-code-new', rule: { limit: 30, windowMs: DAY } });
    const make = (tv: LicenceKeys, home: HouseholdKeys, from = ip) => call(createHousehold, 'household', { ...tvBody(tv), ...homeBody(home), label: label(home) }, deps(), from);
    const made: { tv: LicenceKeys; home: HouseholdKeys }[] = [];
    for (let i = 0; i < 30; i++) {
      // The household's writes are 30 in 10 minutes.
      clock = T0 + Math.floor(i / 15) * 600_001;
      const one = { tv: newTv(), home: newHome() };
      made.push(one);
      expect((await make(one.tv, one.home)).status).toBe(200);
    }
    clock = T0 + 3_600_000;
    const late = { tv: newTv(), home: newHome() };
    expect(await make(late.tv, late.home)).toMatchObject(limitedAnswer);
    expect(await client.household.count({ where: { id: late.home.householdId } })).toBe(0);
    expect((await make(made[0]!.tv, made[0]!.home)).status).toBe(200);
    expect((await call(joinHousehold, 'seat', { ...tvBody(late.tv), ...homeBody(made[0]!.home), label: label(made[0]!.home) }, deps(), ip)).status).toBe(200);
    // A join to a code that isn't there makes none: it gets its own answer.
    const lost = newHome();
    expect((await call(joinHousehold, 'seat', { ...tvBody(newTv()), ...homeBody(lost), label: label(lost) }, deps(), ip)).status).toBe(404);
    // Another address, and the same one a day later.
    expect((await make(newTv(), newHome(), '192.0.2.12')).status).toBe(200);
    clock = T0 + DAY;
    expect((await make(newTv(), newHome())).status).toBe(200);
  });

  it('refuse the 61st seat list from one address in 10 minutes', async () => {
    const tv = newTv();
    const home = newHome();
    tokenDoc(await create(tv, home));
    for (let i = 0; i < 60; i++) expect((await call(listSeats, 'seats', { tvId: tv.tvId, secret: tv.secret, ...homeBody(home) }, deps(), '192.0.2.10')).status).toBe(200);
    expect(await call(listSeats, 'seats', { tvId: tv.tvId, secret: tv.secret, ...homeBody(home) }, deps(), '192.0.2.10')).toMatchObject(limitedAnswer);
  });

  it('key on an HMAC of the address: a redeem by a new TV counts its own limit and the new TVs’ one', async () => {
    const limits = vi.spyOn(limiter, 'limit');
    const tv = newTv();
    await redeem(tv, newCode(), deps(), '203.0.113.5');
    await create(tv, newHome());
    const secret = 'r'.repeat(32);
    expect(limits.mock.calls.map((c) => c[0]).slice(0, 2)).toStrictEqual([rateKey('licence-redeem', '203.0.113.5', secret), rateKey('licence-register', '203.0.113.5', secret)]);
    expect(limits.mock.calls[2]![0]).toMatch(/^licence-household:/);
    expect(JSON.stringify(limits.mock.calls)).not.toContain('203.0.113.5');
  });
});

describe('the routes', () => {
  const saved = process.env.DATABASE_URL;
  const routes = { redeem: redeemRouteModule, household: householdRouteModule, seat: seatRouteModule, seats: seatsRouteModule, 'seat/remove': seatRemoveRouteModule };

  beforeEach(() => {
    process.env.DATABASE_URL = url;
    resetLiveConfig();
    resetServices();
    resetLicenceSetup();
  });

  afterEach(() => {
    if (saved === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = saved;
    resetServices();
    resetLicenceSetup();
  });

  it('answer the preflight with POST and the content type’s header', () => {
    for (const [name, route] of Object.entries(routes)) {
      const response = route.OPTIONS();
      expect([name, response.status, response.headers.get('access-control-allow-origin'), response.headers.get('access-control-allow-methods'), response.headers.get('access-control-allow-headers')]).toStrictEqual([
        name,
        204,
        '*',
        'POST, OPTIONS',
        'content-type',
      ]);
    }
  });

  it('take the dev app’s `browser` outside Vercel, through the process’s setup', async () => {
    const tv = newTv();
    const code = newCode();
    await voucher(code);
    const browser = { platform: 'browser', appVersion: '1.1.0' };
    expect(tokenDoc(await answer(checkRouteModule.POST(request('check', tvBody(tv, browser)))), DEV_PUBLIC_KEY)).toMatchObject({ state: 'exempt' });
    expect(tokenDoc(await answer(redeemRouteModule.POST(request('redeem', { ...tvBody(tv, browser), code }))), DEV_PUBLIC_KEY)).toMatchObject({ state: 'licensed' });
  });

  it('answer 503 with CORS when the database is missing, naming the route in the log', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    delete process.env.DATABASE_URL;
    const tv = newTv();
    const home = newHome();
    const bodies = {
      redeem: { ...tvBody(tv), code: newCode() },
      household: { ...tvBody(tv), ...homeBody(home), label: label(home) },
      seat: { ...tvBody(tv), ...homeBody(home), label: label(home) },
      seats: { tvId: tv.tvId, secret: tv.secret, ...homeBody(home) },
      'seat/remove': { tvId: tv.tvId, secret: tv.secret, ...homeBody(home), seat: toBase64Url(new Uint8Array(16)) },
    };
    for (const [name, route] of Object.entries(routes)) {
      expect(await answer(route.POST(request(name, bodies[name as keyof typeof bodies])))).toStrictEqual(refusal(503, 'unavailable'));
    }
    // A failed read is never kept, so each route's live config reads (and fails) again.
    expect(errors.mock.calls).toStrictEqual(['redeem', 'household', 'seat', 'seats', 'seat-remove'].flatMap((name) => [['live config: read failed (Error)'], [`licence: ${name} failed (Error)`]]));
  });

  /**
   * "The server keeps only hashes and sealed labels" (ADR-016 §A and §B): a voucher redeemed, a
   * household made from a real Lablo code, a second TV joined, the seats listed and one removed,
   * all through the route files. Every row of every table and every log line is then searched for
   * the TVs' ids and secrets, the code, the household's key and `auth`, the labels' text and the
   * voucher's code, as text, as hex and inside any base64 run (`leaks`).
   */
  it('keep only hashes and sealed labels, through the process’s services and the dev key', async () => {
    const logged: string[] = [];
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        logged.push(args.map(String).join(' '));
      });
    }
    const [one, two] = [newTv(), newTv()];
    const lablo = newHouseholdCode();
    const key = await deriveHouseholdKey(lablo);
    const home = householdKeys(key);
    const code = newCode();
    await voucher(code);
    const texts = ['Living room', 'غرفة الجلوس'];
    const hex = (value: string): string => Buffer.from(value, 'base64url').toString('hex');
    const secrets = [one.tvId, one.secret, two.tvId, two.secret, home.auth, toBase64Url(key), toBase64Url(home.labelKey)];
    const needles = [...secrets, ...secrets.map(hex), ...secrets.map((s) => hex(s).toUpperCase()), lablo, code, ...texts];

    const post = async (name: keyof typeof routes, body: unknown): Promise<Answer> => answer(routes[name].POST(request(name, body)));
    const tokenFrom = (got: Answer) => tokenDoc(got, DEV_PUBLIC_KEY);
    expect(tokenFrom(await post('redeem', { ...tvBody(one), code }))).toMatchObject({ state: 'licensed' });
    expect(tokenFrom(await post('household', { ...tvBody(one), ...homeBody(home), label: label(home, texts[0]) }))).toMatchObject({ state: 'licensed', seats: 1 });
    expect(tokenFrom(await post('seat', { ...tvBody(two), ...homeBody(home), label: label(home, texts[1]) }))).toMatchObject({ state: 'licensed', seats: 2 });
    const list = seatList(await post('seats', { tvId: two.tvId, secret: two.secret, ...homeBody(home), ...AGREED_NOW }));
    expect(list.map((seat) => openSeatLabel(seat.label, home.labelKey))).toStrictEqual(texts);
    expect(seatList(await post('seat/remove', { tvId: two.tvId, secret: two.secret, ...homeBody(home), seat: list[0]!.seat }))).toHaveLength(1);
    expect((await post('seats', { tvId: two.tvId, secret: newTv().secret, ...homeBody(home) })).status).toBe(401);
    expect(tokenFrom(await answer(checkRouteModule.POST(request('check', tvBody(two)))))).toMatchObject({ state: 'licensed', seats: 1 });
    const secret = services().rateSecret;
    expect(secret.length).toBeGreaterThanOrEqual(32);

    const parts: string[] = [...logged];
    const tables = await raw.query<{ tablename: string }>(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT LIKE '\\_%'`);
    for (const { tablename } of tables.rows) {
      const rows = await raw.query<{ j: unknown }>(`SELECT row_to_json(t) AS j FROM "${tablename}" t`);
      parts.push(JSON.stringify(rows.rows));
    }
    const held = parts.join('\n');
    // The search sees the rows: it finds what they hold, and would find a secret or a label.
    expect(held).toContain(home.householdId);
    expect(held).toContain(tokenHash(home.auth)!);
    expect(held).toContain(voucherHash(code));
    expect(leaks(`${held}\n${texts[1]}`, needles)).toStrictEqual([texts[1]]);
    expect(leaks(`${held}\n${Buffer.from(code).toString('base64')}`, needles)).toStrictEqual([code]);
    expect(leaks(`${held}\n${hex(home.auth)}`, needles)).toStrictEqual([hex(home.auth)]);
    expect(leaks(held, needles)).toStrictEqual([]);
    expect(logged).toStrictEqual([]);
  });
});

/**
 * "No address stored" (docs/design/admin-panel.md, "## Verification", finding 9; RELAY step
 * 94c2): the check reads the request's address for the VPN sign and keeps only a date. A check, a
 * redeem, a household's create and join and a payment start, each from one IPv4 and one IPv6
 * TEST-NET address, then every value of every row of every table is searched for either address
 * in every form it could be written in. The geo header is sent too, so the check writes its
 * country rows.
 */
describe('no address stored (step 94c2)', () => {
  const V4 = '192.0.2.7';
  const V6 = '2001:db8::7';
  /** Each address as text, as a number and as hex, lower case (the search is too). */
  const FORMS = [V4, '3221225991', 'c0000207', V6, '2001:0db8:0000:0000:0000:0000:0000:0007', '20010db8000000000000000000000007', '42540766411282592856903984951653826567'];

  /** The geo header Vercel adds. */
  const withCountry = (r: Request): Request => {
    r.headers.set('x-vercel-ip-country', 'AE');
    return r;
  };

  it('keeps no request’s address in any row, in any form', async () => {
    // The forms are the addresses': the integer and hex ones computed here too.
    expect([String(((192 * 256 + 0) * 256 + 2) * 256 + 7), (3221225991).toString(16), BigInt('0x20010db8000000000000000000000007').toString()]).toStrictEqual([FORMS[1], FORMS[2], FORMS[6]]);
    for (const ip of [V4, V6]) {
      const one = newTv();
      const two = newTv();
      const home = newHome();
      const code = newCode();
      await voucher(code);
      const sent = async (handler: Handler, path: string, body: unknown): Promise<number> => (await handler(deps(), withCountry(request(path, body, ip)))).status;
      expect(await sent(checkLicence, 'check', tvBody(one))).toBe(200);
      expect(await sent(redeemLicence, 'redeem', { ...tvBody(one), code })).toBe(200);
      expect(await sent(createHousehold, 'household', { ...tvBody(one), ...homeBody(home), label: label(home) })).toBe(200);
      expect(await sent(joinHousehold, 'seat', { ...tvBody(two), ...homeBody(home), label: label(home, 'Bedroom') })).toBe(200);
      expect(await sent(startPayment, 'payment', { tvId: two.tvId, secret: two.secret, ...homeBody(home), ...AGREED_NOW })).toBe(204);
      expect(await sent(checkLicence, 'check', tvBody(two))).toBe(200);
    }

    const parts: string[] = [];
    const tables = await raw.query<{ tablename: string }>(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT LIKE '\\_%'`);
    for (const { tablename } of tables.rows) {
      const rows = await raw.query<{ j: unknown }>(`SELECT row_to_json(t) AS j FROM "${tablename}" t`);
      parts.push(JSON.stringify(rows.rows));
    }
    const held = parts.join('\n').toLowerCase();
    // The search sees what the requests wrote: the countries, the payment start, the seats.
    expect(await client.tvCountry.count()).toBe(4);
    expect(await client.paymentStart.count()).toBe(2);
    expect(await client.seat.count()).toBe(4);
    expect(held).toContain('"country":"ae"');
    expect(FORMS.filter((form) => held.includes(form))).toStrictEqual([]);
  });
});

describe('block and freeze (step 94c3a)', () => {
  const block = (tv: LicenceKeys, at: Date | null = new Date(T0)) => client.trial.update({ where: { tvIdHash: tv.tvIdHash }, data: { blockedAt: at } });
  const freeze = (home: HouseholdKeys, at: Date | null = new Date(T0)) => client.household.update({ where: { id: home.householdId }, data: { frozenAt: at } });
  const BLOCKED = refusal(403, 'blocked');
  /** `payment`'s 204 has no body: 204, or the refusal's answer. */
  const pay = async (tv: LicenceKeys, home: HouseholdKeys): Promise<Answer | 204> => {
    const response = await startPayment(deps(), request('payment', { tvId: tv.tvId, secret: tv.secret, ...homeBody(home), ...AGREED_NOW }));
    return response.status === 204 ? 204 : answer(response);
  };

  /** Every row of every table, as text: a refused request leaves it as it was (counts would miss an upsert, a label or a licence moved). */
  async function everyRow(): Promise<string> {
    const tables = await raw.query<{ tablename: string }>(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT LIKE '\\_%' ORDER BY tablename`);
    expect(tables.rows.map((row) => row.tablename)).toEqual(expect.arrayContaining(['Trial', 'Household', 'Seat', 'Licence', 'Voucher', 'PaymentStart', 'PaymentIssue', 'TvCountry']));
    const parts: string[] = [];
    for (const { tablename } of tables.rows) {
      const rows = await raw.query<{ j: string }>(`SELECT row_to_json(t)::text AS j FROM "${tablename}" t ORDER BY 1`);
      parts.push(`${tablename}: ${rows.rows.map((row) => row.j).join('\n')}`);
    }
    return parts.join('\n');
  }

  /** A code with two TVs (`tv` made it, `two` joined), `tv`'s payment start, and an unused Home code. */
  async function household(): Promise<{ tv: LicenceKeys; two: LicenceKeys; home: HouseholdKeys; code: string; twoSeat: string }> {
    const tv = newTv();
    const two = newTv();
    const home = newHome();
    const code = newCode();
    await voucher(code);
    tokenDoc(await create(tv, home));
    tokenDoc(await join(two, home));
    expect(await pay(tv, home)).toBe(204);
    const twoSeat = (await client.seat.findUniqueOrThrow({ where: { tvIdHash: two.tvIdHash } })).id;
    return { tv, two, home, code, twoSeat };
  }

  it('answers a blocked TV’s check `locked` with `blocked`, whatever it holds, writes no lock-on date, and gives the old answer back once unblocked', async () => {
    const tv = newTv();
    const code = newCode();
    await voucher(code);
    expect(tokenDoc(await redeem(tv, code, locked()))).toMatchObject({ state: 'licensed', licence: { kind: 'home' } });
    const fresh = newTv();
    expect(tokenDoc(await check(fresh))).toMatchObject({ state: 'exempt' });
    await block(tv);
    await block(fresh);
    clock += HOUR;
    for (const one of [tv, fresh]) {
      expect(tokenDoc(await check(one, locked()))).toStrictEqual({ v: 1, tvIdHash: one.tvIdHash, seats: 0, serverNow: clock, expiresAt: clock + WEEK, state: 'locked', blocked: true });
    }
    expect(await client.trial.findUniqueOrThrow({ where: { tvIdHash: fresh.tvIdHash } })).toMatchObject({ lockFrom: null, lastCheckAt: new Date(clock) });
    await block(tv, null);
    await block(fresh, null);
    expect(tokenDoc(await check(tv, locked()))).toStrictEqual({ v: 1, tvIdHash: tv.tvIdHash, seats: 0, serverNow: clock, expiresAt: clock + WEEK, state: 'licensed', licence: { kind: 'home' } });
    expect(tokenDoc(await check(fresh, locked()))).toMatchObject({ state: 'trial' });
  });

  it('the panel’s block and freeze (step 94c3b, `admin/blocking.ts`): the next check answers `blocked`, and once undone the old answer', async () => {
    const { tv, two, home, code } = await household();
    expect(tokenDoc(await redeem(tv, code))).toMatchObject({ state: 'licensed', licence: { kind: 'home' } });
    expect(await client.$transaction((tx) => setTvBlockedIn(tx, tv.tvIdHash, true, clock, 1))).toBe(1);
    expect(tokenDoc(await check(tv))).toMatchObject({ state: 'locked', blocked: true });
    expect(tokenDoc(await check(two))).toMatchObject({ state: 'licensed', licence: { kind: 'home' } });
    expect(await client.$transaction((tx) => setTvBlockedIn(tx, tv.tvIdHash, false, clock, 1))).toBe(1);
    expect(tokenDoc(await check(tv))).toMatchObject({ state: 'licensed', licence: { kind: 'home' } });
    expect(await client.$transaction((tx) => setHouseholdFrozenIn(tx, home.householdId, true, clock, { households: 1, tvs: 2 }))).toStrictEqual({ households: 1, tvs: 2 });
    for (const one of [tv, two]) expect(tokenDoc(await check(one))).toMatchObject({ state: 'locked', blocked: true });
    expect(await client.$transaction((tx) => setHouseholdFrozenIn(tx, home.householdId, false, clock, { households: 1, tvs: 2 }))).toStrictEqual({ households: 1, tvs: 2 });
    for (const one of [tv, two]) expect(tokenDoc(await check(one))).toMatchObject({ state: 'licensed', licence: { kind: 'home' }, seats: 2 });
  });

  it('sends the block’s reason as `why` (legal Task 13): the TV’s own block first, else its household’s freeze; none without a reason, and none once undone', async () => {
    const { tv, two, home } = await household();
    const why = async (one: LicenceKeys) => (tokenDoc(await check(one)) as { why?: string }).why;
    expect(await client.$transaction((tx) => setHouseholdFrozenIn(tx, home.householdId, true, clock, { households: 1, tvs: 2 }, 'order'))).toStrictEqual({ households: 1, tvs: 2 });
    expect(tokenDoc(await check(two))).toMatchObject({ state: 'locked', blocked: true, why: 'order' });
    expect(await why(tv)).toBe('order');
    // The TV's own block names its own reason over the household's.
    expect(await client.$transaction((tx) => setTvBlockedIn(tx, tv.tvIdHash, true, clock, 1, 'security'))).toBe(1);
    expect(await why(tv)).toBe('security');
    expect(await why(two)).toBe('order');
    // A block with no reason (from before the reasons were kept) falls back to the freeze's.
    expect(await client.$transaction((tx) => setTvBlockedIn(tx, tv.tvIdHash, false, clock, 1))).toBe(1);
    expect(await client.$transaction((tx) => setTvBlockedIn(tx, tv.tvIdHash, true, clock, 1))).toBe(1);
    expect(await why(tv)).toBe('order');
    expect(await client.$transaction((tx) => setHouseholdFrozenIn(tx, home.householdId, false, clock, { households: 1, tvs: 2 }))).toStrictEqual({ households: 1, tvs: 2 });
    // Blocked alone, with no reason: `blocked` and no `why`; the unfrozen TV is licensed again with none.
    expect(tokenDoc(await check(tv))).toStrictEqual({ v: 1, tvIdHash: tv.tvIdHash, seats: 0, serverNow: clock, expiresAt: clock + WEEK, state: 'locked', blocked: true });
    expect(tokenDoc(await check(two))).not.toHaveProperty('why');
    expect(await client.$transaction((tx) => setTvBlockedIn(tx, tv.tvIdHash, false, clock, 1))).toBe(1);
    expect(await client.$transaction((tx) => setTvBlockedIn(tx, tv.tvIdHash, true, clock, 1, 'misuse'))).toBe(1);
    expect(await why(tv)).toBe('misuse');
  });

  it('sends a warning (`warn`, terms 20.3) while it runs: the TV’s own first, else its household’s, in any state but a block; cleared, none', async () => {
    const { tv, two, home, code } = await household();
    expect(tokenDoc(await redeem(tv, code))).toMatchObject({ state: 'licensed', licence: { kind: 'home' } });
    const warnOf = async (one: LicenceKeys) => (tokenDoc(await check(one)) as { warn?: unknown }).warn;
    const until = clock + 14 * DAY;
    expect(await client.$transaction((tx) => setWarnIn(tx, { householdId: home.householdId }, { why: 'notice', until }, 1))).toBe(1);
    expect(tokenDoc(await check(two))).toMatchObject({ state: 'licensed', licence: { kind: 'home' }, warn: { why: 'notice', until } });
    expect(await warnOf(tv)).toStrictEqual({ why: 'notice', until });
    // The TV's own warning wins over its household's; the other TV keeps the household's.
    expect(await client.$transaction((tx) => setWarnIn(tx, { tvIdHash: tv.tvIdHash }, { why: 'misuse', until: until - DAY }, 1))).toBe(1);
    expect(await warnOf(tv)).toStrictEqual({ why: 'misuse', until: until - DAY });
    expect(await warnOf(two)).toStrictEqual({ why: 'notice', until });
    // Past its own date the TV gets the household's again; past both, none.
    clock = until - DAY;
    expect(await warnOf(tv)).toStrictEqual({ why: 'notice', until });
    clock = until;
    expect(await warnOf(tv)).toBeUndefined();
    expect(await warnOf(two)).toBeUndefined();
    // A blocked TV is told its block, never a warning.
    expect(await client.$transaction((tx) => setWarnIn(tx, { tvIdHash: tv.tvIdHash }, { why: 'security', until: clock + DAY }, 1))).toBe(1);
    expect(await client.$transaction((tx) => setTvBlockedIn(tx, tv.tvIdHash, true, clock, 1, 'misuse'))).toBe(1);
    expect(tokenDoc(await check(tv))).toStrictEqual({ v: 1, tvIdHash: tv.tvIdHash, seats: 0, serverNow: clock, expiresAt: clock + WEEK, state: 'locked', blocked: true, why: 'misuse' });
    expect(await client.$transaction((tx) => setTvBlockedIn(tx, tv.tvIdHash, false, clock, 1))).toBe(1);
    expect(await warnOf(tv)).toStrictEqual({ why: 'security', until: clock + DAY });
    // Cleared: none, and a second clear changes nothing.
    expect(await client.$transaction((tx) => setWarnIn(tx, { tvIdHash: tv.tvIdHash }, null, 1))).toBe(1);
    expect(await client.$transaction((tx) => setWarnIn(tx, { tvIdHash: tv.tvIdHash }, null, null))).toBe(0);
    expect(await warnOf(tv)).toBeUndefined();
    // A TV with no Lablo code, in its trial, gets its own.
    const alone = newTv();
    tokenDoc(await check(alone, locked()));
    expect(await client.$transaction((tx) => setWarnIn(tx, { tvIdHash: alone.tvIdHash }, { why: 'order', until: clock + DAY }, 1))).toBe(1);
    expect(tokenDoc(await check(alone, locked()))).toMatchObject({ state: 'trial', warn: { why: 'order', until: clock + DAY } });
  });

  it('answers every TV of a frozen household `blocked`, refuses a TV that names it (a new one gets no row), and gives the old answers back once unfrozen', async () => {
    const { tv, two, home, code } = await household();
    expect(tokenDoc(await redeem(tv, code))).toMatchObject({ state: 'licensed', licence: { kind: 'home' } });
    const known = newTv();
    tokenDoc(await check(known));
    const fresh = newTv();
    await freeze(home);
    for (const one of [tv, two]) expect(tokenDoc(await check(one))).toMatchObject({ state: 'locked', blocked: true });
    const before = await everyRow();
    expect(await join(known, home)).toStrictEqual(BLOCKED);
    expect(await join(fresh, home)).toStrictEqual(BLOCKED);
    expect(await create(fresh, home)).toStrictEqual(BLOCKED);
    expect(await everyRow()).toBe(before);
    // Its own check isn't refused: it is seated nowhere.
    expect(tokenDoc(await check(known))).not.toHaveProperty('blocked');
    await freeze(home, null);
    for (const one of [tv, two]) expect(tokenDoc(await check(one))).toMatchObject({ state: 'licensed', licence: { kind: 'home' }, seats: 2 });
    expect(tokenDoc(await join(known, home))).toMatchObject({ state: 'licensed', seats: 3 });
  });

  type Setup = Awaited<ReturnType<typeof household>>;
  const ROUTES: [string, (s: Setup) => Promise<Answer | 204>][] = [
    ['redeem', (s) => redeem(s.tv, s.code)],
    ['household (a new label)', (s) => create(s.tv, s.home)],
    ['seat', (s) => join(s.tv, s.home)],
    ['seat/remove', (s) => remove(s.tv, s.home, s.twoSeat)],
    ['payment', (s) => pay(s.tv, s.home)],
  ];

  it.each(ROUTES)('refuses `%s` from a blocked TV with a 403 `blocked` before any write, and after its secret', async (_route, send) => {
    const s = await household();
    await block(s.tv);
    const before = await everyRow();
    expect(await send(s)).toStrictEqual(BLOCKED);
    expect(await send({ ...s, tv: { ...s.tv, secret: newTv().secret } })).toStrictEqual(refusal(401, 'unauthorized'));
    expect(await everyRow()).toBe(before);
    // The other TV of the code isn't refused.
    expect(tokenDoc(await check(s.two))).not.toHaveProperty('blocked');
  });

  it.each(ROUTES)('refuses `%s` from a TV of a frozen household with a 403 `blocked` before any write', async (_route, send) => {
    const s = await household();
    await freeze(s.home);
    const before = await everyRow();
    expect(await send(s)).toStrictEqual(BLOCKED);
    expect(await everyRow()).toBe(before);
  });

  it('refuses a removal in a frozen household from a TV seated nowhere, under the household’s lock and after its auth', async () => {
    const s = await household();
    const known = newTv();
    tokenDoc(await check(known));
    await freeze(s.home);
    const before = await everyRow();
    expect(await remove(known, s.home, s.twoSeat)).toStrictEqual(BLOCKED);
    expect(await remove(known, { ...s.home, auth: newHome().auth }, s.twoSeat)).toStrictEqual(refusal(401, 'unauthorized'));
    expect(await everyRow()).toBe(before);
  });

  it('refuses a join that waited on the household’s lock while a freeze landed', async () => {
    const s = await household();
    const known = newTv();
    tokenDoc(await check(known));
    const got = await whileHeld(
      async (held) => {
        await held.query('UPDATE "Household" SET "frozenAt" = now() WHERE "id" = $1', [s.home.householdId]);
      },
      () => join(known, s.home),
    );
    expect(got).toStrictEqual(BLOCKED);
    expect(await client.seat.count({ where: { householdId: s.home.householdId } })).toBe(2);
  });

  it('gives a blocked TV’s One to the next TV of its code, and back once it is unblocked', async () => {
    const tv = newTv();
    const two = newTv();
    const home = newHome();
    const code = newCode();
    await voucher(code, 1, 'one');
    tokenDoc(await create(tv, home));
    tokenDoc(await join(two, home));
    expect(tokenDoc(await redeem(tv, code))).toMatchObject({ state: 'licensed', licence: { kind: 'one' } });
    expect(tokenDoc(await check(two))).toMatchObject({ state: 'exempt' });
    await block(tv);
    expect(tokenDoc(await check(two))).toMatchObject({ state: 'licensed', licence: { kind: 'one' } });
    await block(tv, null);
    expect(tokenDoc(await check(two))).toMatchObject({ state: 'exempt' });
    expect(tokenDoc(await check(tv))).toMatchObject({ state: 'licensed', licence: { kind: 'one' } });
  });
});

describe('the abuse watch’s counters (step 94c5)', () => {
  const failed = async (tv: LicenceKeys) => client.trial.findUniqueOrThrow({ where: { tvIdHash: tv.tvIdHash }, select: { failedCodes: true, failedTryAt: true } });
  const tries = async (code: string) => (await client.voucher.findUniqueOrThrow({ where: { codeHash: voucherHash(code) } })).failedTries;
  const joins = async (home: HouseholdKeys) => client.household.findUniqueOrThrow({ where: { id: home.householdId }, select: { refusedJoins: true, lastRefusedJoinAt: true } });

  it('counts a refused redeem on the TV, and a used-up code’s on the code too; a redeem that works counts nothing', async () => {
    const [one, two] = [newTv(), newTv()];
    const code = newCode();
    await voucher(code);
    tokenDoc(await redeem(one, code));
    expect(await failed(one)).toStrictEqual({ failedCodes: 0, failedTryAt: null });
    // The same TV again gets its token: not a refusal.
    tokenDoc(await redeem(one, code));
    expect([await failed(one), await tries(code)]).toStrictEqual([{ failedCodes: 0, failedTryAt: null }, 0]);
    expect(await redeem(two, code)).toStrictEqual(refusal(409, 'conflict'));
    clock += HOUR;
    expect(await redeem(two, code)).toStrictEqual(refusal(409, 'conflict'));
    expect([await failed(two), await tries(code)]).toStrictEqual([{ failedCodes: 2, failedTryAt: new Date(clock) }, 2]);
    // A code that doesn't exist counts on the TV alone (there is no voucher row to count it on).
    clock += HOUR;
    expect(await redeem(two, newCode())).toStrictEqual(refusal(404, 'not_found'));
    expect([await failed(two), await tries(code), await client.voucher.count()]).toStrictEqual([{ failedCodes: 3, failedTryAt: new Date(clock) }, 2, 1]);
  });

  it('counts a used-up lock voucher’s tries too', async () => {
    const [one, two] = [newTv(), newTv()];
    const code = newCode();
    await voucher(code, 1, 'lock');
    tokenDoc(await redeem(one, code, locked()));
    expect(await redeem(two, code, locked())).toStrictEqual(refusal(409, 'conflict'));
    expect([await failed(one), (await failed(two)).failedCodes, await tries(code)]).toStrictEqual([{ failedCodes: 0, failedTryAt: null }, 1, 1]);
  });

  it('counts nothing for a blocked TV (refused before any write)', async () => {
    const [one, two] = [newTv(), newTv()];
    const code = newCode();
    await voucher(code);
    tokenDoc(await redeem(one, code));
    tokenDoc(await check(two));
    await client.trial.update({ where: { tvIdHash: two.tvIdHash }, data: { blockedAt: new Date(T0) } });
    expect(await redeem(two, code)).toStrictEqual(refusal(403, 'blocked'));
    expect(await redeem(two, newCode())).toStrictEqual(refusal(403, 'blocked'));
    expect([await failed(two), await tries(code)]).toStrictEqual([{ failedCodes: 0, failedTryAt: null }, 0]);
  });

  it('counts a join refused by a full household, with its time; a join that seats, a label change and a frozen household’s refusal count nothing', async () => {
    const home = newHome();
    const tvs = Array.from({ length: 7 }, () => newTv());
    tokenDoc(await create(tvs[0]!, home));
    for (const tv of tvs.slice(1, 5)) tokenDoc(await join(tv, home));
    tokenDoc(await join(tvs[2]!, home, 'Office'));
    expect(await joins(home)).toStrictEqual({ refusedJoins: 0, lastRefusedJoinAt: null });
    clock += HOUR;
    expect(await join(tvs[5]!, home)).toStrictEqual(refusal(409, 'conflict'));
    expect(await joins(home)).toStrictEqual({ refusedJoins: 1, lastRefusedJoinAt: new Date(clock) });
    clock += HOUR;
    expect(await create(tvs[6]!, home)).toStrictEqual(refusal(409, 'conflict'));
    expect(await joins(home)).toStrictEqual({ refusedJoins: 2, lastRefusedJoinAt: new Date(clock) });
    // Another household's full refusal isn't this one's.
    const other = newHome();
    tokenDoc(await create(newTv(), other));
    expect((await joins(other)).refusedJoins).toBe(0);
    await client.household.update({ where: { id: home.householdId }, data: { frozenAt: new Date(T0) } });
    clock += HOUR;
    expect(await join(tvs[5]!, home)).toStrictEqual(refusal(403, 'blocked'));
    expect((await joins(home)).refusedJoins).toBe(2);
  });
});
