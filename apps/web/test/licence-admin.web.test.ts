import { randomBytes } from 'node:crypto';
import type { HouseholdKeys, LicenceKeys } from '@lablo/crypto';
import { deriveHouseholdKey, householdKeys, licenceKeys, newHouseholdCode, sealSeatLabel, signKeyPairFromSeed, toBase64Url, verifyLicenceToken } from '@lablo/crypto';
import type { LicencePolicy, LicenceTokenDoc } from '@lablo/protocol';
import { licenceTokenDocSchema, licenceTokenResponseSchema, seatListResponseSchema, voucherCode } from '@lablo/protocol';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { leaks } from '../../../e2e/no-plaintext';
import { DEV_SEAL_ID, devOpened } from './admin-seal-dev';
import type { CliIo } from '../admin/licence-cli';
import { databaseLine, runLicenceCli } from '../admin/licence-cli';
import { BATCH_MAX, batchCloseScope, batchCodes, batchDesk, batchList, closeBatchIn, codeBatches, makeBatch } from '../admin/batches';
import { tvDesk } from '../admin/desk';
import { CountChanged, revokeVoucherIn } from '../admin/licence-admin';
import type { PrismaClient } from '../src/generated/prisma/client';
import { createDb } from '../src/server/db';
import type { LicenceDeps } from '../src/server/licence';
import { checkLicence, createHousehold, joinHousehold, LICENCE_PASS_MS, listSeats, LOCK_VOUCHER_BACK_MS, redeemByDay, redeemByEnd, redeemLicence, removeSeat, voucherHash } from '../src/server/licence';
import { MemoryRateLimiter } from '../src/server/rate-limit';
import { storeRefHash } from '../src/server/stores/products';

/**
 * `pnpm licence` against a real Postgres (RELAY step 71d, docs/runbooks/licence.md): vouchers made
 * and redeemed, refunds the token sees, a reviewer's `lock` voucher, seats removed, the lookups,
 * dry runs that write nothing, and "a code is printed once, the Lablo code never". Each command
 * runs through `runLicenceCli` with the test's client, as `apps/web/admin/licence.ts` runs it.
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
const DB_LINE = databaseLine(url);
const DRY = 'Nothing written: run again with --yes to write.';

const nothing = (): never => {
  throw new Error('no store here');
};

function deps(changes: Partial<LicenceDeps> = {}): LicenceDeps {
  return { db: () => client, limiter, rateSecret: 'r'.repeat(32), now: () => clock, signer: SIGNER, policy: null, production: false, samsung: nothing, paymentwall: nothing, ...changes };
}

type Rule = LicencePolicy['rules'][number];
const lockOn = (): LicenceDeps => deps({ policy: { rules: [{ id: 'all', match: {}, lock: true, from: T0 - DAY } satisfies Rule], trialDays: 42, graceDays: 14, tokenKeys: [SIGNER.publicKey] } });

const newTv = (): LicenceKeys => licenceKeys(new Uint8Array(randomBytes(32)));

interface Ran {
  readonly status: number;
  readonly lines: string[];
  readonly errors: string[];
  readonly asked: string[];
}

/** `pnpm licence <argv>` with the test's database; `code` answers the Lablo code's prompt. */
async function run(argv: string[], code?: string): Promise<Ran> {
  const lines: string[] = [];
  const errors: string[] = [];
  const asked: string[] = [];
  const io: CliIo = {
    out: (line) => lines.push(line),
    err: (line) => errors.push(line),
    ask: (prompt) => {
      asked.push(prompt);
      return code === undefined ? Promise.reject(new Error('nobody to ask')) : Promise.resolve(code);
    },
    now: () => clock,
    random: (n) => new Uint8Array(randomBytes(n)),
  };
  let closed = 0;
  const status = await runLicenceCli(argv, io, () => ({ url, client, close: () => Promise.resolve(void closed++) }));
  expect(closed).toBe(1);
  return { status, lines, errors, asked };
}

/** The codes a `voucher --yes` printed: the indented lines after "Shown this once:". */
function codesOf(ran: Ran): string[] {
  const at = ran.lines.findIndex((line) => line.endsWith('Shown this once:'));
  expect(at).toBeGreaterThan(0);
  return ran.lines.slice(at + 1).map((line) => {
    expect(line.startsWith('  ')).toBe(true);
    return line.slice(2);
  });
}

let addresses = 0;
function request(path: string, body: unknown): Request {
  addresses += 1;
  return new Request(`http://localhost:3100/v1/licence/${path}`, { method: 'POST', headers: { 'x-forwarded-for': `203.0.113.${addresses % 250}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
}

const APP = { platform: 'webos', appVersion: '1.1.0' };
type Handler = (deps: LicenceDeps, request: Request) => Promise<Response>;
async function call(handler: Handler, path: string, body: unknown, d: LicenceDeps = deps()): Promise<{ status: number; body: unknown }> {
  const response = await handler(d, request(path, body));
  return { status: response.status, body: await response.json() };
}

function tokenDoc(got: { status: number; body: unknown }): LicenceTokenDoc {
  expect(got.status).toBe(200);
  const token = licenceTokenResponseSchema.parse(got.body);
  expect(verifyLicenceToken(token, [SIGNER.publicKey])).toBe(true);
  return licenceTokenDocSchema.parse(JSON.parse(token.doc));
}

const tvBody = (tv: LicenceKeys) => ({ tvId: tv.tvId, secret: tv.secret, ...APP });
const check = (tv: LicenceKeys, d?: LicenceDeps) => call(checkLicence, 'check', tvBody(tv), d);
const redeem = (tv: LicenceKeys, code: string, d?: LicenceDeps) => call(redeemLicence, 'redeem', { ...tvBody(tv), code }, d);
const homeBody = (home: HouseholdKeys) => ({ householdId: home.householdId, auth: home.auth });
const create = (tv: LicenceKeys, home: HouseholdKeys, label: string) => call(createHousehold, 'household', { ...tvBody(tv), ...homeBody(home), label: sealSeatLabel(label, home.labelKey) });
const join = (tv: LicenceKeys, home: HouseholdKeys, label: string, key: Uint8Array = home.labelKey) => call(joinHousehold, 'seat', { ...tvBody(tv), ...homeBody(home), label: sealSeatLabel(label, key) });
const remove = (tv: LicenceKeys, home: HouseholdKeys, seat: string) => call(removeSeat, 'seat/remove', { tvId: tv.tvId, secret: tv.secret, ...homeBody(home), seat });
const seatRemovals = async (home: HouseholdKeys): Promise<Date[]> => (await client.household.findUniqueOrThrow({ where: { id: home.householdId } })).seatRemovals;
const NO_REMOVALS = 'removals in the last 30 days: 0 of 5';

/** A household made from a real Lablo code (scrypt and all), with its first TV seated. */
async function household(labels: readonly string[]): Promise<{ code: string; home: HouseholdKeys; key: Uint8Array; tvs: LicenceKeys[]; seats: string[] }> {
  const code = newHouseholdCode();
  const key = await deriveHouseholdKey(code);
  const home = householdKeys(key);
  const tvs: LicenceKeys[] = [];
  for (const [i, label] of labels.entries()) {
    const tv = newTv();
    clock += 1000;
    tokenDoc(await (i === 0 ? create(tv, home, label) : join(tv, home, label)));
    tvs.push(tv);
  }
  const listed = await call(listSeats, 'seats', { tvId: tvs[0]!.tvId, secret: tvs[0]!.secret, ...homeBody(home) });
  const seats = seatListResponseSchema.parse(listed.body).seats.map((seat) => seat.seat);
  return { code, home, key, tvs, seats };
}

const iso = (ms: number): string => new Date(ms).toISOString();

/**
 * A licence row as a store's purchase writes it (the routes are tested in their own files): a One
 * or a Home, with no end; `covered` is the TV that paid, the one a One covers.
 */
async function bought(householdId: string, store: string, ref: string, kind: 'one' | 'home' | 'upgrade', at = clock, covered: LicenceKeys | null = null): Promise<bigint> {
  const row = await client.licence.create({ data: { householdId, kind, until: null, store, receiptHash: storeRefHash(ref), coveredTvIdHash: covered?.tvIdHash ?? null, createdAt: new Date(at) } });
  return row.id;
}

/**
 * A pass from a pass voucher (no store sells one, decision 20): `voucher --kind pass` made and
 * redeemed at `at` by `tv`, a seated TV, so its household holds a year from `at`. The licence's id.
 */
async function passGiven(tv: LicenceKeys, at = clock): Promise<bigint> {
  const now = clock;
  clock = at;
  const [code] = codesOf(await run(['voucher', '--kind', 'pass', '--yes']));
  tokenDoc(await redeem(tv, code!));
  clock = now;
  return (await client.licence.findFirstOrThrow({ where: { voucherHash: voucherHash(code!) }, select: { id: true } })).id;
}

/** What a TV's check says: its state, its licence's kind (or none) and what its code holds. */
async function stateOf(tv: LicenceKeys): Promise<{ state: string; kind: string | null; code: unknown }> {
  const doc = tokenDoc(await check(tv));
  return { state: doc.state, kind: doc.state === 'licensed' ? doc.licence.kind : null, code: doc.codeLicence ?? null };
}

async function wipe(): Promise<void> {
  for (const table of ['WebOrder', 'Licence', 'Seat', 'Household', 'Voucher', 'VoucherBatch', 'Trial']) await raw.query(`DELETE FROM "${table}"`);
}

const counts = async () => [await client.voucher.count(), await client.licence.count(), await client.seat.count(), await client.household.count(), await client.trial.count()];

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

describe('voucher', () => {
  it('is a dry run without --yes: it says what it would make, prints no code and writes nothing', async () => {
    const ran = await run(['voucher', '--kind', 'home', '--uses', '2', '--count', '3']);
    expect(ran).toStrictEqual({ status: 0, lines: [DB_LINE, 'Dry run: would make 3 Home vouchers of 2 uses each.', DRY], errors: [], asked: [] });
    expect(await counts()).toStrictEqual([0, 0, 0, 0, 0]);
  });

  it('makes the codes with --yes: each printed once, only its hash kept, each one a TV can redeem (a beta tester’s Home)', async () => {
    const ran = await run(['voucher', '--kind', 'home', '--uses', '2', '--count', '3', '--yes']);
    expect(ran.status).toBe(0);
    expect(ran.lines.slice(0, 2)).toStrictEqual([DB_LINE, 'Made 3 Home vouchers of 2 uses each. Shown this once:']);
    const codes = codesOf(ran);
    expect(codes).toHaveLength(3);
    expect(new Set(codes).size).toBe(3);
    for (const code of codes) expect(voucherCode.safeParse(code).success).toBe(true);
    const rows = await client.voucher.findMany({ orderBy: { codeHash: 'asc' } });
    // Step 94d1: one batch for the run; each code numbered in it in the printed order, and sealed for the admin panel (the dev key here).
    const [batch] = await client.voucherBatch.findMany();
    expect(await client.voucherBatch.count()).toBe(1);
    expect(batch).toStrictEqual({ id: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/), kind: 'home', count: 3, maxUses: 2, name: 'Made with the CLI', purpose: null, notes: null, redeemBy: null, createdAt: new Date(T0), closedAt: null });
    const placed = { batchId: batch!.id, redeemBy: null, sealedCode: expect.any(String), sealKeyId: DEV_SEAL_ID, lastUsedAt: null, closedAt: null };
    expect(rows).toStrictEqual(
      codes.map((code, i) => ({ codeHash: voucherHash(code), kind: 'home', maxUses: 2, uses: 0, createdAt: new Date(T0), failedTries: 0, index: i + 1, ...placed })).sort((a, b) => (a.codeHash < b.codeHash ? -1 : 1)),
    );
    for (const code of codes) expect(devOpened(rows.find((row) => row.codeHash === voucherHash(code))!.sealedCode)).toBe(code);
    const tv = newTv();
    expect(tokenDoc(await redeem(tv, codes[1]!, lockOn()))).toMatchObject({ state: 'licensed', licence: { kind: 'home' } });
    expect(await client.voucher.findUnique({ where: { codeHash: voucherHash(codes[1]!) } })).toMatchObject({ uses: 1 });
  });

  it('says one voucher of one use plainly, and makes a pass voucher that gives a year', async () => {
    const ran = await run(['voucher', '--kind', 'pass', '--yes']);
    expect(ran.lines.slice(0, 2)).toStrictEqual([DB_LINE, 'Made 1 pass voucher of 1 use. Shown this once:']);
    const [code] = codesOf(ran);
    expect(tokenDoc(await redeem(newTv(), code!))).toMatchObject({ state: 'licensed', licence: { kind: 'pass', until: T0 + LICENCE_PASS_MS } });
    expect((await run(['voucher', '--kind', 'lock', '--uses', '4'])).lines).toStrictEqual([DB_LINE, 'Dry run: would make 1 lock voucher of 4 uses.', DRY]);
  });

  it('makes a One voucher (a website code’s kind): no end, and it covers the TV that redeems it, one of its code', async () => {
    const ran = await run(['voucher', '--kind', 'one', '--yes']);
    expect(ran.lines.slice(0, 2)).toStrictEqual([DB_LINE, 'Made 1 One voucher of 1 use. Shown this once:']);
    const [code] = codesOf(ran);
    expect(await client.voucher.findUnique({ where: { codeHash: voucherHash(code!) }, select: { kind: true, maxUses: true } })).toStrictEqual({ kind: 'one', maxUses: 1 });
    const { home, tvs } = await household(['Living room', 'Bedroom']);
    expect(tokenDoc(await redeem(tvs[1]!, code!))).toMatchObject({ state: 'licensed', licence: { kind: 'one' } });
    expect(await client.licence.findMany({ select: { householdId: true, tvIdHash: true, kind: true, until: true, coveredTvIdHash: true } })).toStrictEqual([
      { householdId: home.householdId, tvIdHash: null, kind: 'one', until: null, coveredTvIdHash: tvs[1]!.tvIdHash },
    ]);
    // The TV that typed the code, not the earliest added.
    expect([await stateOf(tvs[0]!), await stateOf(tvs[1]!)]).toStrictEqual([
      { state: 'exempt', kind: null, code: { kind: 'one', ones: 1 } },
      { state: 'licensed', kind: 'one', code: { kind: 'one', ones: 1 } },
    ]);
  });

  it('marks a database that isn’t local on its first line', async () => {
    const lines: string[] = [];
    const remote = 'postgresql://owner:pw@ep-x.neon.tech/neondb';
    const io: CliIo = { out: (line) => lines.push(line), err: (line) => lines.push(line), ask: () => Promise.reject(new Error('no')), now: () => clock, random: (n) => new Uint8Array(n) };
    expect(await runLicenceCli(['voucher', '--kind', 'home'], io, () => ({ url: remote, client, close: () => Promise.resolve() }))).toBe(0);
    expect(lines[0]).toBe('database: ep-x.neon.tech:5432/neondb (not local)');
  });
});

describe('a lock voucher (a reviewer’s: it shows the lock)', () => {
  async function lockVoucher(maxUses = 1): Promise<string> {
    const [code] = codesOf(await run(['voucher', '--kind', 'lock', '--uses', String(maxUses), '--yes']));
    return code!;
  }

  it('ends the trial of a TV in it at once, under a rule that locks: the redeem answers locked, and so does the next check', async () => {
    const tv = newTv();
    expect(tokenDoc(await check(tv, lockOn()))).toMatchObject({ state: 'trial', trialEnds: T0 + 42 * DAY });
    const code = await lockVoucher(2);
    clock = T0 + DAY;
    expect(tokenDoc(await redeem(tv, code, lockOn()))).toStrictEqual({ v: 1, tvIdHash: tv.tvIdHash, state: 'locked', seats: 0, serverNow: T0 + DAY, expiresAt: T0 + 8 * DAY });
    expect(await client.trial.findUnique({ where: { tvIdHash: tv.tvIdHash }, select: { lockFrom: true } })).toStrictEqual({ lockFrom: new Date(T0 + DAY - LOCK_VOUCHER_BACK_MS) });
    expect(await client.voucher.findUnique({ where: { codeHash: voucherHash(code) }, select: { uses: true } })).toStrictEqual({ uses: 1 });
    expect(await client.licence.count()).toBe(0);
    clock = T0 + 2 * DAY;
    expect(tokenDoc(await check(tv, lockOn()))).toMatchObject({ state: 'locked' });
  });

  it('leaves the rule to decide: where the lock is off the TV stays exempt, and locks once a rule does', async () => {
    const tv = newTv();
    const code = await lockVoucher();
    expect(tokenDoc(await redeem(tv, code))).toMatchObject({ state: 'exempt' });
    expect(await client.trial.findUnique({ where: { tvIdHash: tv.tvIdHash }, select: { lockFrom: true } })).toStrictEqual({ lockFrom: new Date(T0 - LOCK_VOUCHER_BACK_MS) });
    expect(tokenDoc(await check(tv, lockOn()))).toMatchObject({ state: 'locked' });
  });

  it('can’t outrun a licence: a licensed TV stays licensed', async () => {
    const tv = newTv();
    const [home] = codesOf(await run(['voucher', '--kind', 'home', '--yes']));
    tokenDoc(await redeem(tv, home!, lockOn()));
    expect(tokenDoc(await redeem(tv, await lockVoucher(), lockOn()))).toMatchObject({ state: 'licensed', licence: { kind: 'home' } });
  });

  it('uses a use at each redeem, the same TV’s too, and refuses past its uses (409) changing nothing', async () => {
    const [one, two] = [newTv(), newTv()];
    const code = await lockVoucher(2);
    tokenDoc(await redeem(one, code, lockOn()));
    expect(tokenDoc(await redeem(one, code, lockOn()))).toMatchObject({ state: 'locked' });
    expect(await client.voucher.findUnique({ where: { codeHash: voucherHash(code) }, select: { uses: true } })).toStrictEqual({ uses: 2 });
    tokenDoc(await check(two, lockOn()));
    expect(await redeem(two, code, lockOn())).toStrictEqual({ status: 409, body: { error: 'conflict' } });
    expect(await client.trial.findUnique({ where: { tvIdHash: two.tvIdHash }, select: { lockFrom: true } })).toStrictEqual({ lockFrom: new Date(T0) });
    expect(tokenDoc(await check(two, lockOn()))).toMatchObject({ state: 'trial' });
  });
});

describe('a code’s redeem-by date (step 94d1)', () => {
  const EXPIRED = { status: 410, body: { error: 'expired' } };
  async function dated(code: string, kind: string, redeemBy: Date | null, maxUses = 2): Promise<void> {
    await client.voucher.create({ data: { codeHash: voucherHash(code), kind, maxUses, redeemBy } });
  }
  const row = (code: string) => client.voucher.findUniqueOrThrow({ where: { codeHash: voucherHash(code) }, select: { uses: true, failedTries: true, lastUsedAt: true, redeemBy: true } });

  it('is the end of its day anywhere on earth (UTC-12); a text that isn’t a real day is none', () => {
    expect(redeemByEnd('2026-12-31')).toStrictEqual(new Date('2027-01-01T12:00:00.000Z'));
    expect(redeemByEnd('2028-02-29')).toStrictEqual(new Date('2028-03-01T12:00:00.000Z'));
    for (const text of ['2027-02-29', '2026-13-01', '2026-12-00', '2026-1-01', '2026-12-01T00:00', ' 2026-12-01', '']) expect(redeemByEnd(text), text).toBeNull();
  });

  it('prints back as the day it was made from (the CSV and the cards, step 94d3)', () => {
    for (const day of ['2026-12-31', '2028-02-29', '2027-01-01', '2027-06-15']) expect(redeemByDay(redeemByEnd(day)!), day).toBe(day);
  });

  it('refuses a code past its date with 410, writes nothing and counts the try; no date redeems as before', async () => {
    await dated('RB0000000001', 'home', new Date(T0 - 1));
    const tv = newTv();
    expect(await redeem(tv, 'RB0000000001', lockOn())).toStrictEqual(EXPIRED);
    expect(await row('RB0000000001')).toMatchObject({ uses: 0, failedTries: 1, lastUsedAt: null });
    expect(await client.licence.count()).toBe(0);
    expect(await client.trial.findUnique({ where: { tvIdHash: tv.tvIdHash }, select: { failedCodes: true } })).toStrictEqual({ failedCodes: 1 });
    // Exactly at its end it no longer redeems.
    await dated('RB0000000002', 'home', new Date(T0));
    expect(await redeem(newTv(), 'RB0000000002', lockOn())).toStrictEqual(EXPIRED);
    await dated('RB0000000003', 'home', null);
    expect(tokenDoc(await redeem(newTv(), 'RB0000000003', lockOn()))).toMatchObject({ state: 'licensed', licence: { kind: 'home' } });
    expect(await row('RB0000000003')).toMatchObject({ uses: 1, lastUsedAt: new Date(T0) });
  });

  it('redeems on its last day in every zone, read back the same with the process in Cairo time', async () => {
    const zone = process.env.TZ;
    process.env.TZ = 'Africa/Cairo';
    try {
      const end = redeemByEnd('2026-12-01')!;
      await dated('RB0000000004', 'home', end);
      expect((await row('RB0000000004')).redeemBy).toStrictEqual(end);
      // 11:59:59 UTC on 2 December is still 1 December at UTC-12.
      clock = end.getTime() - 1000;
      expect(tokenDoc(await redeem(newTv(), 'RB0000000004', lockOn()))).toMatchObject({ state: 'licensed' });
      expect(await row('RB0000000004')).toMatchObject({ uses: 1, lastUsedAt: new Date(clock) });
      clock = end.getTime();
      expect(await redeem(newTv(), 'RB0000000004', lockOn())).toStrictEqual(EXPIRED);
      expect(await row('RB0000000004')).toMatchObject({ uses: 1, failedTries: 1 });
    } finally {
      if (zone === undefined) delete process.env.TZ;
      else process.env.TZ = zone;
    }
  });

  it('keeps a TV’s own licence: past the date the TV that redeemed it still gets its token, another TV is refused', async () => {
    const end = new Date(T0 + DAY);
    await dated('RB0000000005', 'one', end);
    const tv = newTv();
    expect(tokenDoc(await redeem(tv, 'RB0000000005', lockOn()))).toMatchObject({ state: 'licensed', licence: { kind: 'one' } });
    clock = end.getTime() + DAY;
    expect(tokenDoc(await redeem(tv, 'RB0000000005', lockOn()))).toMatchObject({ state: 'licensed', licence: { kind: 'one' } });
    expect(await redeem(newTv(), 'RB0000000005', lockOn())).toStrictEqual(EXPIRED);
    expect(await row('RB0000000005')).toMatchObject({ uses: 1, failedTries: 1 });
    expect(await client.licence.count()).toBe(1);
  });

  it('refuses a lock code past its date, the same TV’s too, and leaves its trial alone; before it, each use sets its last use', async () => {
    await dated('RB0000000006', 'lock', new Date(T0 + DAY), 3);
    const tv = newTv();
    tokenDoc(await check(tv, lockOn()));
    const before = await client.trial.findUniqueOrThrow({ where: { tvIdHash: tv.tvIdHash }, select: { lockFrom: true } });
    clock = T0 + 2 * DAY;
    expect(await redeem(tv, 'RB0000000006', lockOn())).toStrictEqual(EXPIRED);
    expect(await client.trial.findUniqueOrThrow({ where: { tvIdHash: tv.tvIdHash }, select: { lockFrom: true } })).toStrictEqual(before);
    expect(await row('RB0000000006')).toMatchObject({ uses: 0, failedTries: 1, lastUsedAt: null });
    clock = T0;
    expect(tokenDoc(await redeem(tv, 'RB0000000006', lockOn()))).toMatchObject({ state: 'locked' });
    expect(await row('RB0000000006')).toMatchObject({ uses: 1, lastUsedAt: new Date(T0) });
  });

  it('a redeem racing the date’s end: the statements check the date too, so a stale read passes nothing', async () => {
    // The voucher's read comes back as before its date was reached (no date): only the statements' own check stops it.
    const bound = <T extends object>(target: T, key: string | symbol): unknown => {
      const value: unknown = Reflect.get(target, key);
      return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
    };
    const staleVoucher = new Proxy(client.voucher, {
      get: (target, key) =>
        key === 'findUnique'
          ? async (args: Parameters<typeof target.findUnique>[0]) => {
              const found = (await target.findUnique(args)) as Record<string, unknown> | null;
              return found === null ? null : { ...found, redeemBy: null };
            }
          : bound(target, key),
    });
    const stale = new Proxy(client, { get: (target, key) => (key === 'voucher' ? staleVoucher : bound(target, key)) });
    const raced = (base: LicenceDeps): LicenceDeps => ({ ...base, db: () => stale });
    await dated('RB0000000007', 'home', new Date(T0 - 1));
    await dated('RB0000000008', 'lock', new Date(T0 - 1), 3);
    const tv = newTv();
    tokenDoc(await check(tv, lockOn()));
    expect(await redeem(tv, 'RB0000000007', raced(lockOn()))).toMatchObject({ status: 409 });
    expect(await redeem(tv, 'RB0000000008', raced(lockOn()))).toMatchObject({ status: 409 });
    expect(await row('RB0000000007')).toMatchObject({ uses: 0, lastUsedAt: null });
    expect(await row('RB0000000008')).toMatchObject({ uses: 0, lastUsedAt: null });
    expect(await client.licence.count()).toBe(0);
  });
});

describe('voucher batches (step 94d2)', () => {
  const PLAN = { kind: 'one', count: 3, maxUses: 1, name: 'Launch week', purpose: 'Reviewers', notes: 'Sent by hand', redeemBy: null } as const;
  const seeded = (bytes: number[]) => {
    let i = 0;
    return (n: number) => Uint8Array.from({ length: n }, () => bytes[i++ % bytes.length]!);
  };
  const random = (n: number) => new Uint8Array(randomBytes(n));

  it('makes a batch: its row, each code by its number with its date and its seal, and the codes only in the answer', async () => {
    const redeemBy = redeemByEnd('2027-01-31');
    const made = await makeBatch(client, { ...PLAN, kind: 'home', maxUses: 2, redeemBy }, clock, random);
    expect(made.codes).toHaveLength(3);
    expect(await client.voucherBatch.findUniqueOrThrow({ where: { id: made.batchId } })).toStrictEqual({
      id: made.batchId, kind: 'home', count: 3, maxUses: 2, name: 'Launch week', purpose: 'Reviewers', notes: 'Sent by hand', redeemBy, createdAt: new Date(T0), closedAt: null,
    });
    const rows = await client.voucher.findMany({ where: { batchId: made.batchId }, orderBy: { index: 'asc' } });
    expect(rows.map((row) => [row.index, row.codeHash, row.kind, row.maxUses, row.uses, row.redeemBy, row.sealKeyId])).toStrictEqual(made.codes.map((code, i) => [i + 1, voucherHash(code), 'home', 2, 0, redeemBy, DEV_SEAL_ID]));
    expect(rows.map((row) => devOpened(row.sealedCode))).toStrictEqual(made.codes);
  });

  it('tells two equal codes apart before the write, and takes the panel’s batch id', async () => {
    // The first 12 bytes give one code, the next 12 the same code again, then another.
    const made = await makeBatch(client, { ...PLAN, count: 2 }, clock, seeded([...Array(24).fill(1), ...Array(12).fill(2)]), 'b'.repeat(22));
    expect(made).toStrictEqual({ batchId: 'b'.repeat(22), codes: ['111111111111', '222222222222'] });
    expect(await client.voucher.count({ where: { batchId: 'b'.repeat(22) } })).toBe(2);
  });

  it('caps a batch at 500 codes and 1000 uses a code, writing nothing past them', async () => {
    expect(BATCH_MAX).toBe(500);
    const big = await makeBatch(client, { ...PLAN, count: 500 }, clock, random);
    expect(await client.voucher.count({ where: { batchId: big.batchId } })).toBe(500);
    for (const [count, maxUses] of [[501, 1], [0, 1], [1.5, 1], [1, 0], [1, 1001]] as const) {
      await expect(makeBatch(client, { ...PLAN, count, maxUses }, clock, random), `${count} codes of ${maxUses}`).rejects.toThrow(RangeError);
    }
    expect(await client.voucherBatch.count()).toBe(1);
  });

  it('closes a batch: every code with uses left (one use of two left too) answers 409, used ones and their licences stay', async () => {
    const made = await makeBatch(client, { ...PLAN, kind: 'home', maxUses: 2 }, clock, random);
    const [full, half, unused] = made.codes as [string, string, string];
    for (const code of [full, full, half]) expect((await redeem(newTv(), code, lockOn())).status).toBe(200);
    expect(await batchCloseScope(client, made.batchId)).toStrictEqual({ batches: 1, vouchers: 2 });
    await expect(client.$transaction((tx) => closeBatchIn(tx, made.batchId, clock, { batches: 1, vouchers: 3 }))).rejects.toThrow(CountChanged);
    expect(await client.voucher.count({ where: { batchId: made.batchId, closedAt: { not: null } } })).toBe(0);
    clock += DAY;
    expect(await client.$transaction((tx) => closeBatchIn(tx, made.batchId, clock, { batches: 1, vouchers: 2 }))).toStrictEqual({ batches: 1, vouchers: 2 });
    // A closed batch's code says `stopped` (terms 9.3), still a 409 for an older app; a TV that holds its licence keeps it.
    for (const code of [full, half, unused]) expect(await redeem(newTv(), code, lockOn()), code).toStrictEqual({ status: 409, body: { error: 'stopped' } });
    const rows = await client.voucher.findMany({ where: { batchId: made.batchId }, orderBy: { index: 'asc' }, select: { uses: true, closedAt: true } });
    expect(rows).toStrictEqual([{ uses: 2, closedAt: null }, { uses: 2, closedAt: new Date(clock) }, { uses: 2, closedAt: new Date(clock) }]);
    expect(await client.licence.count({ where: { refundedAt: null } })).toBe(3);
    expect((await client.voucherBatch.findUniqueOrThrow({ where: { id: made.batchId } })).closedAt).toStrictEqual(new Date(clock));
    expect(await client.$transaction((tx) => closeBatchIn(tx, made.batchId, clock + DAY, null))).toStrictEqual({ batches: 0, vouchers: 0 });
    expect((await client.voucherBatch.findUniqueOrThrow({ where: { id: made.batchId } })).closedAt).toStrictEqual(new Date(clock));
  });

  it('counts a batch’s codes after a redeem, a failed try, a refund and a close, and lists each redeem', async () => {
    const made = await makeBatch(client, PLAN, clock, random);
    const [first, second, third] = made.codes as [string, string, string];
    const tv = newTv();
    expect((await redeem(tv, first, lockOn())).status).toBe(200);
    expect(await batchDesk(client, made.batchId)).toMatchObject({ name: 'Launch week', counts: { unused: 2, redeemed: 1, closed: 0, refunded: 0, failedTries: 0 } });
    expect(await redeem(newTv(), first, lockOn())).toStrictEqual({ status: 409, body: { error: 'conflict' } });
    expect((await batchDesk(client, made.batchId))?.counts).toStrictEqual({ unused: 2, redeemed: 1, closed: 0, refunded: 0, failedTries: 1 });
    const [licence] = await client.licence.findMany({ where: { voucherHash: voucherHash(first) } });
    clock += DAY;
    await client.licence.update({ where: { id: licence!.id }, data: { refundedAt: new Date(clock) } });
    expect((await batchDesk(client, made.batchId))?.counts).toStrictEqual({ unused: 2, redeemed: 1, closed: 0, refunded: 1, failedTries: 1 });
    await client.$transaction((tx) => revokeVoucherIn(tx, voucherHash(third), clock, null));
    expect((await batchDesk(client, made.batchId))?.counts).toStrictEqual({ unused: 1, redeemed: 1, closed: 1, refunded: 1, failedTries: 1 });
    const codes = await batchCodes(client, made.batchId);
    expect(codes.map((code) => [code.index, code.uses, code.lastUsedAt, code.closedAt, code.failedTries, code.sealed])).toStrictEqual([
      [1, 1, new Date(T0), null, 1, true],
      [2, 0, null, null, 0, true],
      [3, 1, null, new Date(clock), 0, true],
    ]);
    expect(codes[0]?.redeems).toStrictEqual([{ licenceId: licence!.id, at: new Date(T0), householdId: null, tvIdHash: licence!.tvIdHash, refundedAt: new Date(clock) }]);
    expect(codes.map((code) => code.codeHash)).toStrictEqual([first, second, third].map(voucherHash));
    // The closed code says `stopped` (terms 9.3), not `used`; the batch's open code still redeems.
    expect(await redeem(newTv(), third, lockOn())).toStrictEqual({ status: 409, body: { error: 'stopped' } });
    expect((await redeem(newTv(), second, lockOn())).status).toBe(200);
    expect(await batchDesk(client, 'n'.repeat(22))).toBeNull();
  });

  it('lists batches newest first with their redeems, and counts the codes with no batch that aren’t an order’s', async () => {
    const older = await makeBatch(client, PLAN, clock, random);
    clock += DAY;
    const newer = await makeBatch(client, { ...PLAN, name: 'Second' }, clock, random);
    expect((await redeem(newTv(), older.codes[0]!, lockOn())).status).toBe(200);
    await client.voucher.create({ data: { codeHash: voucherHash('NB0000000001'), kind: 'one', maxUses: 1, createdAt: new Date(T0 - DAY) } });
    await client.voucher.create({ data: { codeHash: voucherHash('NB0000000002'), kind: 'one', maxUses: 1 } });
    await client.webOrder.create({ data: { id: `o${'ab'.repeat(16)}`, kind: 'one', codeHash: voucherHash('NB0000000002'), refHash: storeRefHash('nb-ref') } });
    const { batches, noBatch } = await batchList(client);
    expect(batches.map((batch) => [batch.id, batch.name, batch.redeemed])).toStrictEqual([[newer.batchId, 'Second', 0], [older.batchId, 'Launch week', 1]]);
    expect(noBatch).toBe(1);
    expect((await batchCodes(client, null)).map((code) => [code.codeHash, code.index, code.sealed])).toStrictEqual([[voucherHash('NB0000000001'), null, false]]);
  });

  it('links a licence’s code to its batch on the TV’s desk page', async () => {
    const made = await makeBatch(client, PLAN, clock, random);
    expect((await redeem(newTv(), made.codes[1]!, lockOn())).status).toBe(200);
    const [licence] = await client.licence.findMany({ where: { voucherHash: voucherHash(made.codes[1]!) } });
    const desk = await tvDesk(client, licence!.tvIdHash!, clock);
    expect(desk?.licences.map((row) => row.codeBatch)).toStrictEqual([{ batchId: made.batchId, index: 2 }]);
    expect(await codeBatches(client, [voucherHash('NB0000000009')])).toStrictEqual(new Map());
  });
});

describe('refund', () => {
  it('by a store’s reference: a dry run lists the licence and changes nothing; --yes refunds it and the TVs’ next check sees it', async () => {
    const { home, tvs } = await household(['Living room']);
    const id = await bought(home.householdId, 'samsung', 'INV-1', 'home');
    const line = `  licence ${id}: home (samsung), given ${iso(clock)}, household ${home.householdId}`;
    expect(tokenDoc(await check(tvs[0]!))).toMatchObject({ state: 'licensed' });

    const dry = await run(['refund', '--store', 'samsung', '--ref', 'INV-1']);
    expect(dry).toStrictEqual({ status: 0, lines: [DB_LINE, 'licences: 1', line, 'Dry run: would refund 1 licence.', DRY], errors: [], asked: [] });
    expect(await client.licence.findUnique({ where: { id }, select: { refundedAt: true } })).toStrictEqual({ refundedAt: null });

    const given = clock;
    clock += DAY;
    const done = await run(['refund', '--store', 'samsung', '--ref', 'INV-1', '--yes']);
    expect(done).toStrictEqual({ status: 0, lines: [DB_LINE, 'licences: 1', line, 'Refunded 1 licence. The TVs lock at their next check.'], errors: [], asked: [] });
    expect(await client.licence.findUnique({ where: { id }, select: { refundedAt: true } })).toStrictEqual({ refundedAt: new Date(clock) });
    expect(tokenDoc(await check(tvs[0]!))).toMatchObject({ state: 'exempt' });

    // Again: the first date stays.
    const refunded = clock;
    clock += DAY;
    const again = await run(['refund', '--store', 'samsung', '--ref', 'INV-1', '--yes']);
    expect(again.lines).toStrictEqual([DB_LINE, 'licences: 1', `  licence ${id}: home (samsung), given ${iso(given)}, refunded ${iso(refunded)}, household ${home.householdId}`, 'Refunded 0 licences (1 refunded already keeps the first date).']);
    expect(await client.licence.findUnique({ where: { id }, select: { refundedAt: true } })).toStrictEqual({ refundedAt: new Date(refunded) });
    expect((await run(['refund', '--store', 'samsung', '--ref', 'INV-1'])).lines.slice(-2)).toStrictEqual(['Dry run: would refund 0 licences (1 refunded already keeps the first date).', DRY]);
  });

  it('finds Paymentwall’s ref as the pingback keeps it, and only in its own store', async () => {
    const { home, tvs } = await household(['Den']);
    const id = await bought(home.householdId, 'paymentwall', 'pw ref/1', 'one', clock, tvs[0]!);
    expect(await stateOf(tvs[0]!)).toStrictEqual({ state: 'licensed', kind: 'one', code: { kind: 'one', ones: 1 } });
    expect(await run(['refund', '--store', 'samsung', '--ref', 'pw ref/1'])).toStrictEqual({ status: 1, lines: [DB_LINE], errors: ['No licence found.'], asked: [] });
    const done = await run(['refund', '--store', 'paymentwall', '--ref', 'pw ref/1', '--yes']);
    expect(done.lines[2]).toBe(`  licence ${id}: one (paymentwall), given ${iso(clock)}, covers TV ${tvs[0]!.tvIdHash} first, household ${home.householdId}`);
    expect(await client.licence.findUnique({ where: { id }, select: { refundedAt: true } })).toStrictEqual({ refundedAt: new Date(clock) });
    expect(await stateOf(tvs[0]!)).toStrictEqual({ state: 'exempt', kind: null, code: null });
  });

  it('by a licence’s number: that one only', async () => {
    const { home, tvs } = await household(['Den', 'Kitchen']);
    const one = await bought(home.householdId, 'fake', 'r1', 'one', clock, tvs[0]!);
    const two = await bought(home.householdId, 'fake', 'r2', 'one', clock, tvs[1]!);
    expect([await stateOf(tvs[0]!), await stateOf(tvs[1]!)]).toStrictEqual([
      { state: 'licensed', kind: 'one', code: { kind: 'one', ones: 2 } },
      { state: 'licensed', kind: 'one', code: { kind: 'one', ones: 2 } },
    ]);
    const done = await run(['refund', '--licence', String(two), '--yes']);
    expect(done.status).toBe(0);
    expect(done.lines.slice(1, 2)).toStrictEqual(['licences: 1']);
    const rows = await client.licence.findMany({ orderBy: { id: 'asc' }, select: { id: true, refundedAt: true } });
    expect(rows).toStrictEqual([{ id: one, refundedAt: null }, { id: two, refundedAt: new Date(clock) }]);
    // The refunded One's TV is no longer covered; the other One's still is.
    expect([await stateOf(tvs[0]!), await stateOf(tvs[1]!)]).toStrictEqual([
      { state: 'licensed', kind: 'one', code: { kind: 'one', ones: 1 } },
      { state: 'exempt', kind: null, code: { kind: 'one', ones: 1 } },
    ]);
    expect(await run(['refund', '--licence', String(two + 100n)])).toMatchObject({ status: 1, errors: ['No licence found.'] });
  });

  /** The line a refund adds for an upgrade it leaves with no One (decision 20). */
  const leftAlone = (id: bigint, store: string, done: boolean): string => `  licence ${id}: upgrade (${store}) ${done ? 'is' : 'would be'} left with no One, so it counts for nothing: pnpm licence refund --licence ${id}`;
  const REFUNDED_1 = 'Refunded 1 licence. The TVs lock at their next check.';

  it('names each upgrade a refund leaves with no One beside it (it counts for nothing), in the dry run and with --yes, and none while a One stays', async () => {
    const { home, tvs } = await household(['Den', 'Kitchen']);
    const a = await bought(home.householdId, 'fake', 'a', 'one', clock, tvs[0]!);
    const upgrade = await bought(home.householdId, 'fake', 'u', 'upgrade');
    const b = await bought(home.householdId, 'fake', 'b', 'one', clock, tvs[1]!);
    const homes = { state: 'licensed', kind: 'home', code: { kind: 'home' } };
    expect([await stateOf(tvs[0]!), await stateOf(tvs[1]!)]).toStrictEqual([homes, homes]);

    // Another One stays beside the upgrade: nothing to name.
    expect((await run(['refund', '--licence', String(a)])).lines.slice(3)).toStrictEqual(['Dry run: would refund 1 licence.', DRY]);
    expect((await run(['refund', '--licence', String(b), '--yes'])).lines.slice(3)).toStrictEqual([REFUNDED_1]);
    expect([await stateOf(tvs[0]!), await stateOf(tvs[1]!)]).toStrictEqual([homes, homes]);

    // The last One: the dry run names the upgrade and writes nothing; --yes refunds the One only.
    expect((await run(['refund', '--licence', String(a)])).lines.slice(3)).toStrictEqual(['Dry run: would refund 1 licence.', leftAlone(upgrade, 'fake', false), DRY]);
    expect(await client.licence.findUnique({ where: { id: a }, select: { refundedAt: true } })).toStrictEqual({ refundedAt: null });
    expect((await run(['refund', '--licence', String(a), '--yes'])).lines.slice(3)).toStrictEqual([REFUNDED_1, leftAlone(upgrade, 'fake', true)]);
    expect(await client.licence.findMany({ orderBy: { id: 'asc' }, select: { id: true, refundedAt: true } })).toStrictEqual([
      { id: a, refundedAt: new Date(clock) },
      { id: upgrade, refundedAt: null },
      { id: b, refundedAt: new Date(clock) },
    ]);
    // What the line says: the upgrade alone covers nothing.
    const none = { state: 'exempt', kind: null, code: null };
    expect([await stateOf(tvs[0]!), await stateOf(tvs[1]!)]).toStrictEqual([none, none]);
    // Refunding the upgrade itself names nothing.
    expect((await run(['refund', '--licence', String(upgrade), '--yes'])).lines.slice(3)).toStrictEqual([REFUNDED_1]);
  });

  it('counts each owner apart: a voucher’s refund names the household’s upgrade, not a TV’s own beside its own One, and a TV’s own last One names its own', async () => {
    const { home, tvs } = await household(['Den']);
    const [code] = codesOf(await run(['voucher', '--kind', 'one', '--uses', '2', '--yes']));
    tokenDoc(await redeem(tvs[0]!, code!));
    const own = newTv();
    tokenDoc(await redeem(own, code!));
    const homeUpgrade = await bought(home.householdId, 'fake', 'hu', 'upgrade');
    // The TV with no household bought its own One and an upgrade too.
    const ownRow = async (kind: string, ref: string): Promise<bigint> =>
      (await client.licence.create({ data: { householdId: null, tvIdHash: own.tvIdHash, kind, until: null, coveredTvIdHash: own.tvIdHash, store: 'fake', receiptHash: storeRefHash(ref), createdAt: new Date(clock) } })).id;
    const ownOne = await ownRow('one', 'own-one');
    const ownUpgrade = await ownRow('upgrade', 'own-upgrade');
    expect(await stateOf(tvs[0]!)).toStrictEqual({ state: 'licensed', kind: 'home', code: { kind: 'home' } });
    expect(await stateOf(own)).toStrictEqual({ state: 'licensed', kind: 'home', code: null });

    const dry = await run(['refund', '--voucher', code!]);
    expect(dry.lines.slice(5)).toStrictEqual(['Dry run: would refund 2 licences and close the voucher.', leftAlone(homeUpgrade, 'fake', false), DRY]);
    const done = await run(['refund', '--voucher', code!, '--yes']);
    expect(done.lines.slice(5)).toStrictEqual(['Refunded 2 licences and closed the voucher. The TVs lock at their next check.', leftAlone(homeUpgrade, 'fake', true)]);
    expect(await stateOf(tvs[0]!)).toStrictEqual({ state: 'exempt', kind: null, code: null });
    expect(await stateOf(own)).toStrictEqual({ state: 'licensed', kind: 'home', code: null });

    expect((await run(['refund', '--licence', String(ownOne), '--yes'])).lines.slice(3)).toStrictEqual([REFUNDED_1, leftAlone(ownUpgrade, 'fake', true)]);
    expect(await stateOf(own)).toStrictEqual({ state: 'exempt', kind: null, code: null });
  });

  it('by a voucher: every licence it gave, and the voucher closed so no TV can redeem it', async () => {
    const [code] = codesOf(await run(['voucher', '--kind', 'home', '--uses', '5', '--yes']));
    const { home, tvs } = await household(['Living room']);
    const loose = newTv();
    tokenDoc(await redeem(tvs[0]!, code!));
    clock += 1000;
    tokenDoc(await redeem(loose, code!));
    const rows = await client.licence.findMany({ orderBy: { id: 'asc' }, select: { id: true, createdAt: true } });
    const lines = [
      DB_LINE,
      `voucher: home, uses 2 of 5, made ${iso(T0)}`,
      'licences: 2',
      `  licence ${rows[0]!.id}: home (voucher), given ${iso(rows[0]!.createdAt.getTime())}, household ${home.householdId}`,
      `  licence ${rows[1]!.id}: home (voucher), given ${iso(rows[1]!.createdAt.getTime())}, a TV with no household`,
    ];
    expect(await run(['refund', '--voucher', code!.toLowerCase()])).toStrictEqual({ status: 0, lines: [...lines, 'Dry run: would refund 2 licences and close the voucher.', DRY], errors: [], asked: [] });
    expect(await client.voucher.findUnique({ where: { codeHash: voucherHash(code!) }, select: { uses: true } })).toStrictEqual({ uses: 2 });

    clock += DAY;
    expect(await run(['refund', '--voucher', code!, '--yes'])).toStrictEqual({ status: 0, lines: [...lines, 'Refunded 2 licences and closed the voucher. The TVs lock at their next check.'], errors: [], asked: [] });
    expect(await client.licence.findMany({ orderBy: { id: 'asc' }, select: { refundedAt: true } })).toStrictEqual([{ refundedAt: new Date(clock) }, { refundedAt: new Date(clock) }]);
    expect(await client.voucher.findUnique({ where: { codeHash: voucherHash(code!) }, select: { uses: true, maxUses: true } })).toStrictEqual({ uses: 5, maxUses: 5 });
    // Closed: `stopped` (terms 9.3), a 409 that an older app reads as used up.
    expect(await redeem(newTv(), code!)).toStrictEqual({ status: 409, body: { error: 'stopped' } });
    expect(tokenDoc(await check(tvs[0]!))).toMatchObject({ state: 'exempt' });
    expect(tokenDoc(await check(loose))).toMatchObject({ state: 'exempt' });
  });

  it('by a voucher: only its own licences, and one refunded already keeps its date', async () => {
    const [a] = codesOf(await run(['voucher', '--kind', 'home', '--uses', '3', '--yes']));
    const [b] = codesOf(await run(['voucher', '--kind', 'home', '--yes']));
    const [one, two, three] = [newTv(), newTv(), newTv()];
    tokenDoc(await redeem(one, a!));
    tokenDoc(await redeem(two, a!));
    tokenDoc(await redeem(three, b!));
    const ids = (await client.licence.findMany({ orderBy: { id: 'asc' }, select: { id: true } })).map((row) => row.id);
    clock += DAY;
    const first = clock;
    await run(['refund', '--licence', String(ids[0]), '--yes']);
    clock += DAY;
    const lines = [
      DB_LINE,
      `voucher: home, uses 2 of 3, made ${iso(T0)}`,
      'licences: 2',
      `  licence ${ids[0]}: home (voucher), given ${iso(T0)}, refunded ${iso(first)}, a TV with no household`,
      `  licence ${ids[1]}: home (voucher), given ${iso(T0)}, a TV with no household`,
    ];
    expect((await run(['refund', '--voucher', a!])).lines).toStrictEqual([...lines, 'Dry run: would refund 1 licence (1 refunded already keeps the first date) and close the voucher.', DRY]);
    expect((await run(['refund', '--voucher', a!, '--yes'])).lines).toStrictEqual([...lines, 'Refunded 1 licence (1 refunded already keeps the first date) and closed the voucher. The TVs lock at their next check.']);
    expect(await client.licence.findMany({ orderBy: { id: 'asc' }, select: { refundedAt: true } })).toStrictEqual([{ refundedAt: new Date(first) }, { refundedAt: new Date(clock) }, { refundedAt: null }]);
    expect(await client.voucher.findUnique({ where: { codeHash: voucherHash(b!) }, select: { uses: true, maxUses: true } })).toStrictEqual({ uses: 1, maxUses: 1 });
    expect(tokenDoc(await check(three))).toMatchObject({ state: 'licensed' });
  });

  it('closes a voucher no TV used (a leaked code, a lock voucher), refunding nothing', async () => {
    const [code] = codesOf(await run(['voucher', '--kind', 'lock', '--uses', '3', '--yes']));
    const done = await run(['refund', '--voucher', code!, '--yes']);
    expect(done.lines).toStrictEqual([DB_LINE, `voucher: lock, uses 0 of 3, made ${iso(T0)}`, 'licences: 0', 'Refunded 0 licences and closed the voucher.']);
    // A closed lock voucher says `stopped` too.
    expect(await redeem(newTv(), code!)).toStrictEqual({ status: 409, body: { error: 'stopped' } });
    expect(await run(['refund', '--voucher', '7K3M9QZT2W4X'])).toStrictEqual({ status: 1, lines: [DB_LINE], errors: ['No such voucher.'], asked: [] });
  });
});

describe('seat-remove', () => {
  it('lists the household’s seats with their labels from the code, and a dry run removes nothing', async () => {
    const { code, home, seats } = await household(['Living room', 'غرفة النوم', 'Kitchen']);
    const rows = await client.seat.findMany({ orderBy: [{ addedAt: 'asc' }] });
    const seatLines = ['"Living room"', '"غرفة النوم"', '"Kitchen"'].map((label, i) => `  seat ${seats[i]}: ${label}, added ${iso(rows[i]!.addedAt.getTime())}, last seen ${iso(rows[i]!.seenAt.getTime())}`);
    const head = [DB_LINE, `household ${home.householdId}, made ${iso(T0 + 1000)}`, 'seats: 3 of 5', ...seatLines, NO_REMOVALS];
    const dry = await run(['seat-remove', '--code', '--seat', seats[1]!], code.toLowerCase().replace(/(.{5})/g, '$1-'));
    expect(dry).toStrictEqual({ status: 0, lines: [...head, `Dry run: would remove seat ${seats[1]}.`, DRY], errors: [], asked: ['Lablo code: '] });
    expect(await client.seat.count()).toBe(3);
  });

  it('removes one seat with --yes: the TV keeps its trial, the household its licences', async () => {
    const { code, home, tvs, seats } = await household(['Living room', 'Bedroom', 'Kitchen']);
    const id = await bought(home.householdId, 'fake', 'r1', 'home');
    const done = await run(['seat-remove', '--code', '--seat', seats[1]!, '--yes'], code);
    expect(done.status).toBe(0);
    expect(done.lines.at(-1)).toBe(`Removed seat ${seats[1]}. Trials and licences stay.`);
    expect((await client.seat.findMany({ orderBy: [{ addedAt: 'asc' }], select: { id: true } })).map((seat) => seat.id)).toStrictEqual([seats[0], seats[2]]);
    expect(await client.trial.count()).toBe(3);
    expect(await client.licence.findMany({ select: { id: true, householdId: true } })).toStrictEqual([{ id, householdId: home.householdId }]);
    // Support's removal isn't one of the TVs' (step 78x4).
    expect(await seatRemovals(home)).toStrictEqual([]);
    // The removed TV is outside the household now.
    expect(tokenDoc(await check(tvs[1]!))).toMatchObject({ state: 'exempt', seats: 0 });
    expect(tokenDoc(await check(tvs[0]!))).toMatchObject({ state: 'licensed', licence: { kind: 'home' }, seats: 2 });
  });

  it('removes every seat with --all, by the household’s id too (labels sealed), and the household stays', async () => {
    const other = await household(['Elsewhere']);
    const { home } = await household(['Living room', 'Bedroom']);
    const dry = await run(['seat-remove', '--household', home.householdId, '--all']);
    expect(dry.lines.slice(2, 5)).toStrictEqual(['seats: 2 of 5', expect.stringMatching(/^ {2}seat [A-Za-z0-9_-]{22}: \(sealed\), added /), expect.stringMatching(/: \(sealed\), added /)]);
    expect(dry.lines.slice(-2)).toStrictEqual(['Dry run: would remove all 2 seats.', DRY]);
    const done = await run(['seat-remove', '--household', home.householdId, '--all', '--yes']);
    expect(done.lines.at(-1)).toBe('Removed all 2 seats. Trials and licences stay.');
    expect([await client.seat.count({ where: { householdId: home.householdId } }), await client.household.count()]).toStrictEqual([0, 2]);
    expect(await client.seat.findMany({ select: { id: true } })).toStrictEqual([{ id: other.seats[0] }]);
    expect((await run(['seat-remove', '--household', home.householdId, '--all', '--yes'])).lines.slice(-3)).toStrictEqual(['seats: 0 of 5', NO_REMOVALS, 'Removed all 0 seats. Trials and licences stay.']);
  });

  it('refuses an unknown seat, an unknown household and a text that isn’t a Lablo code (1), removing nothing', async () => {
    const { code, home } = await household(['Living room']);
    for (const yes of [[], ['--yes']]) {
      const missing = await run(['seat-remove', '--code', '--seat', `${'C'.repeat(21)}A`, ...yes], code);
      expect(missing.status).toBe(1);
      expect(missing.errors).toStrictEqual(['No such seat in this household.']);
      expect(missing.lines.slice(-2)).toStrictEqual([expect.stringMatching(/^ {2}seat /), NO_REMOVALS]);
    }
    expect(await run(['seat-remove', '--household', `${'D'.repeat(42)}A`, '--all', '--yes'])).toStrictEqual({ status: 1, lines: [DB_LINE], errors: ['No such household.'], asked: [] });
    expect(await run(['seat-remove', '--code', '--all', '--yes'], newHouseholdCode())).toStrictEqual({ status: 1, lines: [DB_LINE], errors: ['No such household.'], asked: ['Lablo code: '] });
    expect(await run(['seat-remove', '--code', '--all', '--yes'], 'U'.repeat(26))).toStrictEqual({ status: 1, lines: [DB_LINE], errors: ['That isn’t a Lablo code.'], asked: ['Lablo code: '] });
    expect(await client.seat.count()).toBe(1);
    expect(home.householdId).toHaveLength(43);
  });
});

describe('removals-reset (step 78x4)', () => {
  /** Five removals by the TVs a day apart from T0 (`tvs[1]` joins again after each), then a sixth refused. */
  async function capped(home: HouseholdKeys, tvs: readonly LicenceKeys[]): Promise<string> {
    const seatOf = async (): Promise<string> => (await client.seat.findUniqueOrThrow({ where: { tvIdHash: tvs[1]!.tvIdHash } })).id;
    for (let day = 0; day < 5; day++) {
      clock = T0 + day * DAY;
      expect((await remove(tvs[0]!, home, await seatOf())).status).toBe(200);
      tokenDoc(await join(tvs[1]!, home, 'Bedroom'));
    }
    clock = T0 + 5 * DAY;
    expect(await remove(tvs[0]!, home, await seatOf())).toStrictEqual({ status: 409, body: { error: 'conflict', until: T0 + 30 * DAY } });
    return seatOf();
  }

  it('shows the household’s removals, a dry run forgets nothing, and --yes forgets them: its TVs may remove again', async () => {
    const other = await household(['Elsewhere', 'Den']);
    const { code, home, tvs } = await household(['Living room', 'Bedroom']);
    const seat = await capped(home, tvs);
    await capped(other.home, other.tvs);
    const dry = await run(['removals-reset', '--code'], code);
    expect(dry).toMatchObject({ status: 0, errors: [], asked: ['Lablo code: '] });
    expect(dry.lines.slice(1, 3)).toStrictEqual([`household ${home.householdId}, made ${iso(T0 + 3000)}`, 'seats: 2 of 5']);
    expect(dry.lines.slice(-3)).toStrictEqual([`removals in the last 30 days: 5 of 5, one more from ${iso(T0 + 30 * DAY)}`, 'Dry run: would forget 5 removals.', DRY]);
    expect(await seatRemovals(home)).toHaveLength(5);
    const done = await run(['removals-reset', '--household', home.householdId, '--yes']);
    expect(done).toMatchObject({ status: 0, errors: [], asked: [] });
    expect(done.lines.at(-1)).toBe('Forgot 5 removals. Its TVs may remove 5 in the next 30 days.');
    expect(await seatRemovals(home)).toStrictEqual([]);
    // Only that household's.
    expect(await seatRemovals(other.home)).toHaveLength(5);
    expect((await remove(tvs[0]!, home, seat)).status).toBe(200);
    expect((await run(['lookup', '--household', home.householdId])).lines).toContain('removals in the last 30 days: 1 of 5');
  });

  it('counts only the last 30 days’ removals, and refuses an unknown household or a text that isn’t a Lablo code (1)', async () => {
    const { home, tvs } = await household(['Living room', 'Bedroom']);
    await capped(home, tvs);
    clock = T0 + 32 * DAY;
    const later = await run(['removals-reset', '--household', home.householdId]);
    // Days 3 and 4 count; day 2's is 30 days old.
    expect(later.lines.slice(-3)).toStrictEqual(['removals in the last 30 days: 2 of 5', 'Dry run: would forget 2 removals.', DRY]);
    expect(await run(['removals-reset', '--household', `${'D'.repeat(42)}A`, '--yes'])).toStrictEqual({ status: 1, lines: [DB_LINE], errors: ['No such household.'], asked: [] });
    expect(await run(['removals-reset', '--code', '--yes'], 'U'.repeat(26))).toStrictEqual({ status: 1, lines: [DB_LINE], errors: ['That isn’t a Lablo code.'], asked: ['Lablo code: '] });
    expect(await seatRemovals(home)).toHaveLength(5);
  });
});

describe('lookup', () => {
  it('shows a household by its code: its seats with labels, its licences, and what counts now', async () => {
    const other = await household(['Elsewhere']);
    await bought(other.home.householdId, 'fake', 'o1', 'home');
    clock = T0;
    const { code, home, key, seats, tvs } = await household(['Living room']);
    // A seat whose label was sealed under another key: support sees that it doesn't open.
    const stranger = newTv();
    clock += 1000;
    tokenDoc(await join(stranger, home, 'Hidden', new Uint8Array(randomBytes(32))));
    // Passes come from pass vouchers only (decision 20).
    const pass = await passGiven(tvs[0]!, T0);
    const second = await passGiven(tvs[0]!, T0 + DAY);
    const rows = await client.seat.findMany({ where: { householdId: home.householdId }, orderBy: [{ addedAt: 'asc' }] });
    const ran = await run(['lookup', '--code'], code);
    expect(ran).toStrictEqual({
      status: 0,
      lines: [
        DB_LINE,
        `household ${home.householdId}, made ${iso(T0 + 1000)}`,
        'seats: 2 of 5',
        `  seat ${seats[0]}: "Living room", added ${iso(rows[0]!.addedAt.getTime())}, last seen ${iso(rows[0]!.seenAt.getTime())}`,
        `  seat ${rows[1]!.id}: (doesn’t open with this code), added ${iso(rows[1]!.addedAt.getTime())}, last seen ${iso(rows[1]!.seenAt.getTime())}`,
        NO_REMOVALS,
        'licences: 2',
        `  licence ${pass}: pass (voucher), given ${iso(T0)}, until ${iso(T0 + LICENCE_PASS_MS)}, household ${home.householdId}`,
        `  licence ${second}: pass (voucher), given ${iso(T0 + DAY)}, until ${iso(T0 + DAY + LICENCE_PASS_MS)}, household ${home.householdId}`,
        // Passes stack: the second adds its year to the first's end.
        `counts now: a pass until ${iso(T0 + 2 * LICENCE_PASS_MS)}`,
      ],
      errors: [],
      asked: ['Lablo code: '],
    });
    expect(key).toHaveLength(32);
  });

  it('says what counts: a Home over a One over a pass, and nothing once all are refunded', async () => {
    const { home, tvs } = await household(['Den']);
    const counted = async (): Promise<string | undefined> => (await run(['lookup', '--household', home.householdId])).lines.at(-1);
    const pass = await passGiven(tvs[0]!);
    expect(await counted()).toBe(`counts now: a pass until ${iso(clock + LICENCE_PASS_MS)}`);
    const one = await bought(home.householdId, 'fake', 'o1', 'one', clock, tvs[0]!);
    expect(await counted()).toBe('counts now: one');
    const homeId = await bought(home.householdId, 'fake', 'h1', 'home');
    expect(await counted()).toBe('counts now: home');
    await run(['refund', '--licence', String(homeId), '--yes']);
    expect(await counted()).toBe('counts now: one');
    await run(['refund', '--licence', String(one), '--yes']);
    expect(await counted()).toBe(`counts now: a pass until ${iso(clock + LICENCE_PASS_MS)}`);
    await run(['refund', '--licence', String(pass), '--yes']);
    const ran = await run(['lookup', '--household', home.householdId]);
    expect(ran.lines.at(-1)).toBe('counts now: nothing');
    expect(ran.lines[2]).toBe('seats: 1 of 5');
    expect(ran.lines[3]).toMatch(/: \(sealed\), added /);
    expect(await run(['lookup', '--household', 'E'.repeat(43)])).toStrictEqual({ status: 1, lines: [DB_LINE], errors: ['No such household.'], asked: [] });
  });

  it('names the seat a One covers first in a household’s lookup, the TV’s hash elsewhere and once that TV has left the code (decision 20, Q1)', async () => {
    const { home, tvs, seats } = await household(['Den', 'Kitchen']);
    const one = await bought(home.householdId, 'paymentwall', 'pw-1', 'one', clock, tvs[1]!);
    // A One whose TV the server never learnt names none.
    const unnamed = await bought(home.householdId, 'fake', 'f-1', 'one');
    const lineOf = (lines: readonly string[], id: bigint): string | undefined => lines.find((line) => line.startsWith(`  licence ${id}:`));
    const given = `given ${iso(clock)}`;
    const looked = (await run(['lookup', '--household', home.householdId])).lines;
    expect(lineOf(looked, one)).toBe(`  licence ${one}: one (paymentwall), ${given}, covers seat ${seats[1]} first, household ${home.householdId}`);
    expect(lineOf(looked, unnamed)).toBe(`  licence ${unnamed}: one (fake), ${given}, household ${home.householdId}`);
    const byTv = `  licence ${one}: one (paymentwall), ${given}, covers TV ${tvs[1]!.tvIdHash} first, household ${home.householdId}`;
    expect((await run(['lookup', '--licence', String(one)])).lines[2]).toBe(byTv);

    // The Kitchen TV leaves: its One stays named by the TV's hash (it covers the Den now, with the other One).
    expect((await run(['seat-remove', '--household', home.householdId, '--seat', seats[1]!, '--yes'])).status).toBe(0);
    expect(lineOf((await run(['lookup', '--household', home.householdId])).lines, one)).toBe(byTv);
    expect(await stateOf(tvs[0]!)).toStrictEqual({ state: 'licensed', kind: 'one', code: { kind: 'one', ones: 2 } });
  });

  it('marks an upgrade with no One beside it in each lookup (the household’s, its number’s, its receipt’s), none beside its owner’s One (step 90c1)', async () => {
    const { home, tvs } = await household(['Den']);
    const upgrade = await bought(home.householdId, 'paymentwall', 'pw-up-90c1', 'upgrade');
    const lineOf = (lines: readonly string[]): string | undefined => lines.find((line) => line.startsWith(`  licence ${upgrade}:`));
    const plain = `  licence ${upgrade}: upgrade (paymentwall), given ${iso(clock)}, household ${home.householdId}`;
    const alone = `${plain}, no One beside it, so it counts for nothing: pnpm licence refund --licence ${upgrade}`;
    const looked = async (): Promise<(string | undefined)[]> => [
      lineOf((await run(['lookup', '--household', home.householdId])).lines),
      lineOf((await run(['lookup', '--licence', String(upgrade)])).lines),
      lineOf((await run(['lookup', '--store', 'paymentwall', '--ref', 'pw-up-90c1'])).lines),
    ];
    expect(await looked()).toStrictEqual([alone, alone, alone]);
    // A TV's own One is another owner's: still alone.
    const ownOne = await client.licence.create({ data: { tvIdHash: tvs[0]!.tvIdHash, kind: 'one', store: 'fake', receiptHash: storeRefHash('own-one-90c1'), createdAt: new Date(clock) } });
    expect(await looked()).toStrictEqual([alone, alone, alone]);
    // That TV's own upgrade beside its own One counts (the TV is its owner): no mark; that One refunded, marked.
    const ownUpgrade = await client.licence.create({ data: { tvIdHash: tvs[0]!.tvIdHash, kind: 'upgrade', store: 'fake', receiptHash: storeRefHash('own-up-90c1'), createdAt: new Date(clock) } });
    const ownLine = async (): Promise<string | undefined> => (await run(['lookup', '--licence', String(ownUpgrade.id)])).lines.find((line) => line.startsWith(`  licence ${ownUpgrade.id}:`));
    expect(await ownLine()).not.toContain('counts for nothing');
    await run(['refund', '--licence', String(ownOne.id), '--yes']);
    expect(await ownLine()).toContain(`no One beside it, so it counts for nothing: pnpm licence refund --licence ${ownUpgrade.id}`);
    expect(await looked()).toStrictEqual([alone, alone, alone]);
    // The household's One: the upgrade counts (Home), in every lookup.
    const one = await bought(home.householdId, 'paymentwall', 'pw-one-90c1', 'one');
    expect(await looked()).toStrictEqual([plain, plain, plain]);
    expect((await run(['lookup', '--household', home.householdId])).lines.at(-1)).toBe('counts now: home');
    // That One refunded: alone again; and refunded itself, it no longer asks for a refund.
    await run(['refund', '--licence', String(one), '--yes']);
    expect(await looked()).toStrictEqual([alone, alone, alone]);
    await run(['refund', '--licence', String(upgrade), '--yes']);
    const refunded = (await looked())[0];
    expect(refunded).toMatch(new RegExp(`^  licence ${upgrade}: upgrade \\(paymentwall\\), given [^,]+, refunded [^,]+, household ${home.householdId}$`));
  });

  it('a pass past its end counts for nothing', async () => {
    const { home, tvs } = await household(['Den']);
    await passGiven(tvs[0]!, T0 - LICENCE_PASS_MS - DAY);
    expect((await run(['lookup', '--household', home.householdId])).lines.at(-1)).toBe('counts now: nothing');
  });

  it('shows a voucher by its code: its kind, uses and licences, without printing the code', async () => {
    const [code] = codesOf(await run(['voucher', '--kind', 'pass', '--uses', '3', '--yes']));
    const tv = newTv();
    tokenDoc(await redeem(tv, code!));
    const row = (await client.licence.findFirst())!;
    const ran = await run(['lookup', '--voucher', code!]);
    expect(ran).toStrictEqual({
      status: 0,
      lines: [DB_LINE, `voucher: pass, uses 1 of 3, made ${iso(T0)}`, 'licences: 1', `  licence ${row.id}: pass (voucher), given ${iso(T0)}, until ${iso(T0 + LICENCE_PASS_MS)}, a TV with no household`],
      errors: [],
      asked: [],
    });
    expect(await run(['lookup', '--voucher', '7K3M9QZT2W4X'])).toMatchObject({ status: 1, errors: ['No such voucher.'] });
  });

  it('shows a licence by its store’s reference or its number, with its household’s seat count', async () => {
    await household(['Elsewhere']);
    const { home } = await household(['Living room', 'Bedroom']);
    const id = await bought(home.householdId, 'samsung', 'INV-9', 'home');
    const lines = [DB_LINE, 'licences: 1', `  licence ${id}: home (samsung), given ${iso(clock)}, household ${home.householdId}`, `household ${home.householdId}: 2 of 5 seats`];
    expect(await run(['lookup', '--store', 'samsung', '--ref', 'INV-9'])).toStrictEqual({ status: 0, lines, errors: [], asked: [] });
    expect(await run(['lookup', '--licence', String(id)])).toStrictEqual({ status: 0, lines, errors: [], asked: [] });
    expect(await run(['lookup', '--store', 'samsung', '--ref', 'INV-8'])).toStrictEqual({ status: 1, lines: [DB_LINE], errors: ['No licence found.'], asked: [] });
  });

  it('shows a website order by its Paymentwall ref: its dates, its code’s uses and the licences it gave, never the code (step 78w2)', async () => {
    const code = 'M4X7Q2K9T3ZW';
    const id = `o${'a1'.repeat(16)}`;
    await client.webOrder.create({ data: { id, kind: 'home', codeHash: voucherHash(code), refHash: storeRefHash('pw-order-1'), createdAt: new Date(T0 - DAY), paidAt: new Date(T0) } });
    await client.voucher.create({ data: { codeHash: voucherHash(code), kind: 'home', maxUses: 1, uses: 0, createdAt: new Date(T0) } });
    const paid = await run(['lookup', '--store', 'paymentwall', '--ref', 'pw-order-1']);
    expect(paid).toStrictEqual({ status: 0, lines: [DB_LINE, `website order ${id}: home, made ${iso(T0 - DAY)}, paid ${iso(T0)}`, 'its code’s voucher: uses 0 of 1', 'licences: 0'], errors: [], asked: [] });

    tokenDoc(await redeem(newTv(), code));
    const row = (await client.licence.findFirst())!;
    // What the refund's pingback writes (sale.web.test.ts drives it).
    await client.webOrder.update({ where: { id }, data: { refundedAt: new Date(T0 + DAY) } });
    await client.voucher.update({ where: { codeHash: voucherHash(code) }, data: { uses: 1 } });
    await client.licence.update({ where: { id: row.id }, data: { refundedAt: new Date(T0 + DAY) } });
    const refunded = await run(['lookup', '--store', 'paymentwall', '--ref', 'pw-order-1']);
    expect(refunded.lines).toStrictEqual([
      DB_LINE,
      `website order ${id}: home, made ${iso(T0 - DAY)}, paid ${iso(T0)}, refunded ${iso(T0 + DAY)}`,
      'its code’s voucher: uses 1 of 1, closed by the refund',
      'licences: 1',
      `  licence ${row.id}: home (voucher), given ${iso(T0)}, refunded ${iso(T0 + DAY)}, a TV with no household`,
    ]);

    // Refunded before its payment came: no voucher.
    const early = `o${'b2'.repeat(16)}`;
    await client.webOrder.create({ data: { id: early, kind: 'one', codeHash: voucherHash('ZZZZZZZZZZZZ'), refHash: storeRefHash('pw-order-2'), createdAt: new Date(T0), refundedAt: new Date(T0) } });
    expect((await run(['lookup', '--store', 'paymentwall', '--ref', 'pw-order-2'])).lines).toStrictEqual([DB_LINE, `website order ${early}: one, made ${iso(T0)}, not paid, refunded ${iso(T0)}`, 'its code’s voucher: none (no payment came)', 'licences: 0']);
    expect(await run(['lookup', '--store', 'paymentwall', '--ref', 'pw-order-3'])).toStrictEqual({ status: 1, lines: [DB_LINE], errors: ['No licence or website order found.'], asked: [] });
    // A household's licence by a Paymentwall ref is shown as before.
    const { home, tvs } = await household(['Living room']);
    const bought1 = await bought(home.householdId, 'paymentwall', 'pw-household-1', 'one', clock, tvs[0]!);
    expect((await run(['lookup', '--store', 'paymentwall', '--ref', 'pw-household-1'])).lines[2]).toBe(`  licence ${bought1}: one (paymentwall), given ${iso(clock)}, covers TV ${tvs[0]!.tvIdHash} first, household ${home.householdId}`);
    expect(leaks([...paid.lines, ...refunded.lines].join(' '), [code, 'pw-order-1'])).toStrictEqual([]);
  });

  it('shows a TV’s own licence with no household line', async () => {
    const [code] = codesOf(await run(['voucher', '--kind', 'home', '--yes']));
    tokenDoc(await redeem(newTv(), code!));
    const row = (await client.licence.findFirst())!;
    expect(await run(['lookup', '--licence', String(row.id)])).toStrictEqual({ status: 0, lines: [DB_LINE, 'licences: 1', `  licence ${row.id}: home (voucher), given ${iso(T0)}, a TV with no household`], errors: [], asked: [] });
  });
});

describe('no plaintext', () => {
  it('prints a voucher’s code only when it makes it, never the Lablo code, its key or auth, and no table holds them', async () => {
    const texts = ['Living room', 'غرفة الجلوس'];
    const { code: lablo, home, key, seats, tvs } = await household(texts);
    const made = await run(['voucher', '--kind', 'home', '--uses', '2', '--count', '2', '--yes']);
    const codes = codesOf(made);
    tokenDoc(await redeem(tvs[0]!, codes[0]!));
    await bought(home.householdId, 'samsung', 'INV-secret-ref', 'one', clock, tvs[1]!);

    const byCode = await run(['lookup', '--code'], lablo);
    const rest = [
      byCode,
      await run(['lookup', '--voucher', codes[0]!]),
      await run(['lookup', '--store', 'samsung', '--ref', 'INV-secret-ref']),
      await run(['lookup', '--household', home.householdId]),
      await run(['refund', '--voucher', codes[1]!, '--yes']),
      await run(['seat-remove', '--code', '--seat', seats[1]!], lablo),
      await run(['seat-remove', '--code', '--seat', seats[1]!, '--yes'], lablo),
    ];
    const hex = (value: string): string => Buffer.from(value, 'base64url').toString('hex');
    const secrets = [home.auth, toBase64Url(key), toBase64Url(home.labelKey)];
    const needles = [lablo, ...codes, 'INV-secret-ref', ...secrets, ...secrets.map(hex)];
    const printed = rest.flatMap((ran) => [...ran.lines, ...ran.errors]).join('\n');
    // The search sees the output: it finds the household and the labels the code opens.
    expect(printed).toContain(home.householdId);
    expect(byCode.lines.join('\n')).toContain(texts[1]);
    expect(leaks(`${printed}\n${codes[0]}`, needles)).toStrictEqual([codes[0]]);
    expect(leaks(printed, needles)).toStrictEqual([]);
    // Without the code, the labels stay sealed.
    expect(leaks(rest[3]!.lines.join('\n'), texts)).toStrictEqual([]);
    // The creation printed the codes, and nothing else secret.
    expect(leaks(made.lines.join('\n'), needles)).toStrictEqual(codes);

    const parts: string[] = [];
    const tables = await raw.query<{ tablename: string }>(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT LIKE '\\_%'`);
    for (const { tablename } of tables.rows) parts.push(JSON.stringify((await raw.query(`SELECT row_to_json(t) AS j FROM "${tablename}" t`)).rows));
    const held = parts.join('\n');
    expect(held).toContain(voucherHash(codes[0]!));
    expect(leaks(held, [...needles, ...texts])).toStrictEqual([]);
  });
});
