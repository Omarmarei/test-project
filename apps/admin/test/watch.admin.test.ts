import type { MainDb, WatchFlag } from '@lablo/web/admin';
import { WATCH_KINDS, WATCH_THRESHOLDS, createMainDb, watchFlags } from '@lablo/web/admin';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import * as actions from '../src/app/actions';
import { PrismaClient } from '../src/generated/prisma/client';
import type { AdminDb } from '../src/server/db';
import type { PasskeyDeps } from '../src/server/factors';
import { createSession } from '../src/server/factors';
import { secretHash } from '../src/server/secrets';
import { SESSION_COOKIE, STEP_UP_MS } from '../src/server/session';
import { watchView } from '../src/server/watch';
import { MAIN_ROLE, RUNTIME_ROLE } from './admin-db';

/**
 * The abuse watch (RELAY step 94c5) against both real databases: each flag from seeded rows in the
 * main database (read as `lablo_admin`, in sessions that refuse any write), and Close through its
 * action and the one wrapper into the panel's own `WatchClosed` (as its runtime role): a closed
 * flag stays off the page until its evidence grows, and Close is audited and needs a step-up.
 * That the licence routes count the evidence is licence-household.web.test.ts'.
 */

const request = vi.hoisted(() => ({ origin: null as string | null, cookies: new Map<string, string>() }));
const live = vi.hoisted(() => ({ deps: null as unknown }));

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers(request.origin === null ? {} : { origin: request.origin })),
  cookies: () =>
    Promise.resolve({
      get: (name: string) => {
        const value = request.cookies.get(name);
        return value === undefined ? undefined : { name, value };
      },
      set: () => undefined,
    }),
}));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect to ${to}`);
  },
}));
vi.mock('../src/server/live', () => ({ panelDeps: () => live.deps }));

const adminUrl = inject('adminDatabaseUrl');
const mainUrl = inject('mainDatabaseUrl');

/** `url` with every session started as `role` and refusing writes (`default_transaction_read_only`). */
function readOnlyAs(url: string, role: string): string {
  const parsed = new URL(url);
  parsed.searchParams.set('options', `-c role=${role} -c default_transaction_read_only=on`);
  return parsed.toString();
}

let adminOwner: pg.Client;
let pool: pg.Pool;
let db: AdminDb;
let readOnlyPool: pg.Pool;
/** The panel's own database as its runtime role, refusing writes. */
let adminReader: AdminDb;
let deps: PasskeyDeps;
/** The main database as its owner (the seeds). */
let owner: MainDb;
/** The main database as the panel's role, refusing writes. */
let reader: MainDb;
let cookie = '';
/** The audit log's last id before each test (the log is append-only). */
let mark = 0n;

const DAY = 86_400_000;
const START = Date.UTC(2026, 11, 12, 9, 0, 0);
let clock = START;
const ago = (days: number) => new Date(START - days * DAY);
const SITE = { origin: 'https://joudy.lablo.example', rpID: 'joudy.lablo.example' };

// Rows of this file only, 43 characters each (the other files seed the same database with theirs).
const key = (tag: string, fill: string) => `${tag}${fill.repeat(43 - tag.length)}`;
const H_REMOVE = key('wr', 'R');
const H_CHANGE = key('wc', 'C');
const H_REFUSED = key('wj', 'J');
const H_COUNTRIES = key('wn', 'N');
const H_VPN = key('wv', 'V');
const H_QUIET = key('wq', 'Q');
const HOUSEHOLDS = [H_REMOVE, H_CHANGE, H_REFUSED, H_COUNTRIES, H_VPN, H_QUIET];
/** H_CHANGE's five TVs (four added in the window). */
const CHANGE_TVS = ['1', '2', '3', '4', '5'].map((n) => key(`wc${n}`, 'T'));
const TV_N1 = key('wn1', 'T');
const TV_N2 = key('wn2', 'T');
const TV_V1 = key('wv1', 'T');
const TV_V2 = key('wv2', 'T');
const TV_QUIET = key('wq1', 'T');
const TV_HOP = key('wh1', 'T');
const TV_HOP_FEW = key('wh2', 'T');
const TV_FAIL = key('wf1', 'T');
const TV_FAIL_FEW = key('wf2', 'T');
const TV_HOLDER = key('wo1', 'T');
const TVS = [...CHANGE_TVS, TV_N1, TV_N2, TV_V1, TV_V2, TV_QUIET, TV_HOP, TV_HOP_FEW, TV_FAIL, TV_FAIL_FEW, TV_HOLDER];
const CODE_USED = key('wu', 'U');
const CODE_FEW = key('wx', 'X');
const CODES = [CODE_USED, CODE_FEW];
// Batches (ids of 22 characters): BURST has 11 of its 20 codes redeemed within a day of its latest
// redeem (one more exactly a day before it, one two days before); HALF has 12 of 24 (half, not
// over it); FEW has 9 of 12 (under the threshold).
const batchKey = (tag: string) => `${tag}${'B'.repeat(22 - tag.length)}`;
const BATCH_BURST = batchKey('wbb');
const BATCH_HALF = batchKey('wbh');
const BATCH_FEW = batchKey('wbf');
const BATCHES = [BATCH_BURST, BATCH_HALF, BATCH_FEW];
const MINE = new Set([...HOUSEHOLDS, ...TVS, ...CODES, ...BATCHES]);

beforeAll(async () => {
  adminOwner = new pg.Client({ connectionString: adminUrl });
  await adminOwner.connect();
  pool = new pg.Pool({ connectionString: adminUrl, max: 2 });
  pool.on('connect', (client) => {
    void client.query(`SET ROLE ${RUNTIME_ROLE}`);
  });
  db = new PrismaClient({ adapter: new PrismaPg(pool) });
  readOnlyPool = new pg.Pool({ connectionString: readOnlyAs(adminUrl, RUNTIME_ROLE), max: 2 });
  adminReader = new PrismaClient({ adapter: new PrismaPg(readOnlyPool) });
  deps = { db, totpKey: new Uint8Array(32), site: SITE, alert: () => Promise.resolve(), now: () => clock };
  owner = createMainDb(mainUrl);
  reader = createMainDb(readOnlyAs(mainUrl, MAIN_ROLE));
});

afterAll(async () => {
  await db.$disconnect();
  await adminReader.$disconnect();
  await pool.end().catch(() => undefined);
  await readOnlyPool.end().catch(() => undefined);
  await adminOwner.end();
  await owner.$disconnect();
  await reader.$disconnect();
});

const seat = (householdId: string, tvIdHash: string, addedAt: Date) => ({ id: `seat-${tvIdHash.slice(0, 4)}`, householdId, tvIdHash, labelNonce: 'n', labelCt: 'c', addedAt, seenAt: ago(1) });
const country = (tvIdHash: string, code: string, lastSeen: Date) => ({ tvIdHash, country: code, firstSeen: lastSeen, lastSeen, checks: 1 });

async function seed(): Promise<void> {
  await owner.licence.deleteMany({ where: { OR: [{ voucherHash: { in: CODES } }, { householdId: { in: HOUSEHOLDS } }, { tvIdHash: { in: TVS } }] } });
  await owner.voucher.deleteMany({ where: { codeHash: { in: CODES } } });
  await owner.seat.deleteMany({ where: { householdId: { in: HOUSEHOLDS } } });
  await owner.household.deleteMany({ where: { id: { in: HOUSEHOLDS } } });
  await owner.trial.deleteMany({ where: { tvIdHash: { in: TVS } } });
  const trial = (tvIdHash: string, extra: object = {}) => ({ tvIdHash, secretHash: 'secret', platform: 'tizen', firstSeen: ago(60), ...extra });
  await owner.trial.createMany({
    data: [
      ...[...CHANGE_TVS, TV_N1, TV_N2, TV_QUIET, TV_HOP_FEW, TV_HOLDER].map((tv) => trial(tv)),
      trial(TV_V1, { vpnSeenAt: ago(3) }),
      // Seen on a VPN, but before the window: H_VPN's evidence is 1.
      trial(TV_V2, { vpnSeenAt: ago(40) }),
      trial(TV_HOP, { blockedAt: ago(1) }),
      trial(TV_FAIL, { failedCodes: WATCH_THRESHOLDS['failed-codes'], failedTryAt: ago(2) }),
      trial(TV_FAIL_FEW, { failedCodes: WATCH_THRESHOLDS['failed-codes'] - 1, failedTryAt: ago(2) }),
    ],
  });
  const household = (id: string, extra: object = {}) => ({ id, authHash: 'auth', createdAt: ago(60), ...extra });
  await owner.household.createMany({
    data: [
      // Five removals in the window, one before it.
      household(H_REMOVE, { seatRemovals: [ago(40), ago(5), ago(4), ago(3), ago(2), ago(1)] }),
      // Four removals and four TVs added in the window (and one TV added before it): eight changes.
      household(H_CHANGE, { seatRemovals: [ago(6), ago(5), ago(4), ago(3)] }),
      household(H_REFUSED, { refusedJoins: WATCH_THRESHOLDS['refused-joins'], lastRefusedJoinAt: ago(1), frozenAt: ago(1) }),
      household(H_COUNTRIES),
      household(H_VPN),
      // Under every threshold: two refused joins, four removals, two countries.
      household(H_QUIET, { refusedJoins: WATCH_THRESHOLDS['refused-joins'] - 1, lastRefusedJoinAt: ago(1), seatRemovals: [ago(4), ago(3), ago(2), ago(1)] }),
    ],
  });
  await owner.seat.createMany({
    data: [
      ...CHANGE_TVS.map((tv, i) => seat(H_CHANGE, tv, i === 0 ? ago(40) : ago(2))),
      seat(H_COUNTRIES, TV_N1, ago(50)),
      seat(H_COUNTRIES, TV_N2, ago(50)),
      seat(H_VPN, TV_V1, ago(50)),
      seat(H_VPN, TV_V2, ago(50)),
      seat(H_QUIET, TV_QUIET, ago(50)),
      // The TVs that tried codes sit in a household with a licence, and hold none themselves.
      seat(H_QUIET, TV_FAIL, ago(50)),
      seat(H_QUIET, TV_FAIL_FEW, ago(50)),
    ],
  });
  await owner.tvCountry.createMany({
    data: [
      // H_COUNTRIES: AE and SA on one TV, US on the other in the window; GB before it.
      country(TV_N1, 'AE', ago(2)),
      country(TV_N1, 'SA', ago(3)),
      country(TV_N2, 'US', ago(1)),
      country(TV_N2, 'GB', ago(45)),
      country(TV_QUIET, 'AE', ago(1)),
      country(TV_QUIET, 'SA', ago(1)),
      // One TV in three countries in the window; another in two (and a third before it).
      country(TV_HOP, 'FR', ago(1)),
      country(TV_HOP, 'DE', ago(2)),
      country(TV_HOP, 'IT', ago(3)),
      country(TV_HOP_FEW, 'FR', ago(1)),
      country(TV_HOP_FEW, 'DE', ago(2)),
      country(TV_HOP_FEW, 'IT', ago(31)),
    ],
  });
  await owner.voucher.createMany({
    data: [
      { codeHash: CODE_USED, kind: 'home', maxUses: 2, uses: 2, failedTries: WATCH_THRESHOLDS['used-code'], createdAt: ago(20) },
      { codeHash: CODE_FEW, kind: 'one', maxUses: 1, uses: 1, failedTries: WATCH_THRESHOLDS['used-code'] - 1, createdAt: ago(20) },
    ],
  });
  // The batches' codes: `fast` redeemed in the 10 hours up to a day ago, then the slower ones, then unused ones.
  await owner.voucher.deleteMany({ where: { batchId: { in: BATCHES } } });
  await owner.voucherBatch.deleteMany({ where: { id: { in: BATCHES } } });
  const latest = ago(1).getTime();
  const plans: readonly [string, number, number, readonly Date[]][] = [
    [BATCH_BURST, 20, 11, [new Date(latest - 24 * 3_600_000), ago(3)]],
    [BATCH_HALF, 24, 12, []],
    [BATCH_FEW, 12, 9, []],
  ];
  for (const [id, count, fast, slow] of plans) {
    await owner.voucherBatch.create({ data: { id, kind: 'one', count, maxUses: 1, name: 'Watch test', createdAt: ago(10) } });
    const used = [...Array.from({ length: fast }, (_, i) => new Date(latest - i * 3_600_000)), ...slow];
    await owner.voucher.createMany({
      data: Array.from({ length: count }, (_, i) => ({ codeHash: key(`${id.slice(0, 3)}${i + 1}`, 'V'), kind: 'one', maxUses: 1, uses: i < used.length ? 1 : 0, createdAt: ago(10), batchId: id, index: i + 1, lastUsedAt: used[i] ?? null })),
    });
  }
  // CODE_USED's two licences: H_REFUSED's, and a TV's with no household. Their ids are this file's
  // own, as each admin test file's are (desk 1-4, desk-writes 101-103, compliance 9401-9402): on a
  // fresh database the id sequence starts at 1 and would meet another file's rows.
  const licence = (id: bigint, receiptHash: string, holder: { householdId: string } | { tvIdHash: string }) => ({ id, ...holder, kind: 'home', store: 'voucher', receiptHash, voucherHash: CODE_USED, createdAt: ago(10) });
  // Only who holds a licence that counts raises a flag (step 98c1): each household here holds one,
  // the TVs that change country hold their own.
  const bought = (id: bigint, receiptHash: string, holder: { householdId: string } | { tvIdHash: string }) => ({ id, ...holder, kind: 'home', store: 'samsung', receiptHash, createdAt: ago(55) });
  await owner.licence.createMany({ data: [licence(9501n, 'w-receipt-1', { householdId: H_REFUSED }), licence(9502n, 'w-receipt-2', { tvIdHash: TV_HOLDER })] });
  await owner.licence.createMany({
    data: [
      bought(9503n, 'w-receipt-3', { householdId: H_REMOVE }),
      bought(9504n, 'w-receipt-4', { householdId: H_CHANGE }),
      bought(9505n, 'w-receipt-5', { householdId: H_COUNTRIES }),
      bought(9506n, 'w-receipt-6', { householdId: H_VPN }),
      bought(9507n, 'w-receipt-7', { householdId: H_QUIET }),
      bought(9508n, 'w-receipt-8', { tvIdHash: TV_HOP }),
      bought(9509n, 'w-receipt-9', { tvIdHash: TV_HOP_FEW }),
    ],
  });
}

beforeEach(async () => {
  clock = START;
  live.deps = deps;
  request.origin = SITE.origin;
  await adminOwner.query('DELETE FROM "AdminSession"');
  await adminOwner.query('DELETE FROM "WatchClosed"');
  cookie = await createSession(db, 'passkey', clock);
  request.cookies.set(SESSION_COOKIE, cookie);
  await seed();
  mark = BigInt((await adminOwner.query<{ id: string }>('SELECT coalesce(max("id"), 0)::text AS id FROM "AdminAudit"')).rows[0]?.id ?? '0');
});

/** This file's flags among everything the shared database raises. */
const mine = (flags: readonly WatchFlag[]): WatchFlag[] => flags.filter((flag) => MINE.has(flag.subject));
const flag = (kind: WatchFlag['kind'], subject: string, evidence: number, latestAt: Date | null, stopped: boolean | null, holders: WatchFlag['holders'] = []): WatchFlag => ({ kind, subject, evidence, latestAt, stopped, holders });

describe('the abuse watch’s flags', () => {
  it('raises each flag from its rows, at its threshold, and none under it', async () => {
    expect(mine(await watchFlags(reader, START))).toStrictEqual([
      flag('removals', H_REMOVE, 5, ago(1), false),
      flag('seat-changes', H_CHANGE, 8, ago(2), false),
      flag('refused-joins', H_REFUSED, 3, ago(1), true),
      flag('used-code', CODE_USED, 3, null, null, [
        { kind: 'household', id: H_REFUSED },
        { kind: 'tv', id: TV_HOLDER },
      ]),
      flag('household-countries', H_COUNTRIES, 3, ago(1), false),
      flag('household-vpn', H_VPN, 1, ago(3), false),
      flag('tv-countries', TV_HOP, 3, ago(1), true),
      flag('failed-codes', TV_FAIL, 5, ago(2), false),
      flag('batch-burst', BATCH_BURST, 11, ago(1), false),
    ]);
    expect(WATCH_KINDS).toHaveLength(9);
    // A closed batch is stopped already; its flag stays (the codes were redeemed).
    await owner.voucherBatch.update({ where: { id: BATCH_BURST }, data: { closedAt: ago(0) } });
    expect(mine(await watchFlags(reader, START)).at(-1)).toStrictEqual(flag('batch-burst', BATCH_BURST, 11, ago(1), true));
  });

  it('raises a household’s or a TV’s flag only while it holds a licence that counts: not refunded, not ended (step 98c1)', async () => {
    const ours = { id: { gte: 9501n, lte: 9509n } };
    const kinds = async () => mine(await watchFlags(reader, START)).map((one) => `${one.kind} ${one.subject}`);
    const all = await kinds();
    expect(all).toHaveLength(9);
    const codesOnly = [`used-code ${CODE_USED}`, `batch-burst ${BATCH_BURST}`];
    // Refunded: only the flags about codes are left.
    expect((await owner.licence.updateMany({ where: ours, data: { refundedAt: ago(0) } })).count).toBe(9);
    expect(await kinds()).toStrictEqual(codesOnly);
    // Ended this very moment (a pass, the one kind with an end), then in a millisecond.
    await owner.licence.updateMany({ where: ours, data: { refundedAt: null, kind: 'pass', until: new Date(START) } });
    expect(await kinds()).toStrictEqual(codesOnly);
    await owner.licence.updateMany({ where: ours, data: { until: new Date(START + 1) } });
    expect(await kinds()).toStrictEqual(all);
    // A TV's own licence counts with no household, and its household's only while it sits there.
    await owner.seat.deleteMany({ where: { tvIdHash: TV_FAIL } });
    expect(await kinds()).toStrictEqual(all.filter((one) => one !== `failed-codes ${TV_FAIL}`));
    // The other way round: the TV that tried codes holds its own, the one that changed country sits in a household with one.
    await owner.licence.update({ where: { id: 9508n }, data: { tvIdHash: TV_FAIL } });
    expect(await kinds()).toStrictEqual(all.filter((one) => one !== `tv-countries ${TV_HOP}`));
    await owner.seat.create({ data: seat(H_COUNTRIES, TV_HOP, ago(50)) });
    expect(await kinds()).toStrictEqual(all);
  });

  it('drops a windowed flag once its evidence ages out of the window', async () => {
    // 28 days on, the window starts 2 days before START: one removal and one country are left in it.
    const later = START + 28 * DAY;
    const kinds = mine(await watchFlags(reader, later)).map((one) => `${one.kind} ${one.subject}`);
    expect(kinds).not.toContain(`removals ${H_REMOVE}`);
    expect(kinds).not.toContain(`tv-countries ${TV_HOP}`);
    // The counters that aren't windowed stay.
    expect(kinds).toEqual(expect.arrayContaining([`refused-joins ${H_REFUSED}`, `used-code ${CODE_USED}`, `failed-codes ${TV_FAIL}`]));
  });

  it('reads with no write: both databases in sessions that refuse one', async () => {
    // The sessions do refuse a write (so the reads below would fail on one).
    await expect(reader.trial.updateMany({ where: { tvIdHash: TV_HOP }, data: { blockedAt: null } })).rejects.toThrow(/read-only/);
    await expect(adminReader.watchClosed.create({ data: { kind: 'removals', subject: H_REMOVE, evidence: 5, sessionHash: 'h' } })).rejects.toThrow(/read-only/);
    const view = await watchView(adminReader, reader, START);
    expect(mine(view.open)).toHaveLength(9);
  });
});

describe('Close', () => {
  const close = (input: unknown) => actions.closeWatchAction(input);
  const view = async () => {
    const got = await watchView(db, reader, clock);
    return { open: mine(got.open).map((one) => `${one.kind} ${one.subject}`), closed: got.closed };
  };
  const audits = async () =>
    (await adminOwner.query<{ action: string; target: string; outcome: string; after: unknown; session: boolean }>(`SELECT a."action" AS action, a."target" AS target, a."outcome" AS outcome, a."after" AS after, a."sessionHash" = $1 AS session FROM "AdminAudit" AS a WHERE a."action" = 'watch.close' AND a."id" > $2 ORDER BY a."id"`, [secretHash(cookie), mark.toString()])).rows;

  it('keeps a flag off the page until its evidence grows (a new refused join), then again once closed at the new number', async () => {
    expect((await view()).open).toContain(`refused-joins ${H_REFUSED}`);
    expect(await close({ kind: 'refused-joins', subject: H_REFUSED, evidence: 3 })).toStrictEqual({ ok: true });
    expect(await view()).toMatchObject({ closed: 1 });
    expect((await view()).open).not.toContain(`refused-joins ${H_REFUSED}`);
    // The household's other flag (a code it holds) and the rest stay.
    expect((await view()).open).toHaveLength(8);
    const row = await db.watchClosed.findUniqueOrThrow({ where: { kind_subject: { kind: 'refused-joins', subject: H_REFUSED } } });
    expect(row).toStrictEqual({ kind: 'refused-joins', subject: H_REFUSED, evidence: 3, sessionHash: secretHash(cookie), closedAt: new Date(START) });
    // A new refused join: the flag is back.
    await owner.household.update({ where: { id: H_REFUSED }, data: { refusedJoins: { increment: 1 }, lastRefusedJoinAt: ago(0) } });
    expect(await view()).toMatchObject({ closed: 0 });
    expect((await view()).open).toContain(`refused-joins ${H_REFUSED}`);
    clock += 60_000;
    expect(await close({ kind: 'refused-joins', subject: H_REFUSED, evidence: 4 })).toStrictEqual({ ok: true });
    expect((await view()).open).not.toContain(`refused-joins ${H_REFUSED}`);
    expect(await db.watchClosed.findUniqueOrThrow({ where: { kind_subject: { kind: 'refused-joins', subject: H_REFUSED } } })).toMatchObject({ evidence: 4, closedAt: new Date(START + 60_000) });
    expect(await db.watchClosed.count()).toBe(1);
    expect(await audits()).toStrictEqual([
      { action: 'watch.close', target: `refused-joins ${H_REFUSED}`, outcome: 'start', after: null, session: true },
      { action: 'watch.close', target: `refused-joins ${H_REFUSED}`, outcome: 'ok', after: { evidence: 3 }, session: true },
      { action: 'watch.close', target: `refused-joins ${H_REFUSED}`, outcome: 'start', after: null, session: true },
      { action: 'watch.close', target: `refused-joins ${H_REFUSED}`, outcome: 'ok', after: { evidence: 4 }, session: true },
    ]);
  });

  it('shows a closed windowed flag again once its number climbs past the closed one (a fourth country)', async () => {
    expect(await close({ kind: 'tv-countries', subject: TV_HOP, evidence: 3 })).toStrictEqual({ ok: true });
    expect((await view()).open).not.toContain(`tv-countries ${TV_HOP}`);
    await owner.tvCountry.create({ data: country(TV_HOP, 'ES', ago(0)) });
    expect((await view()).open).toContain(`tv-countries ${TV_HOP}`);
  });

  it('closes a batch’s flag by the batch’s id', async () => {
    expect((await view()).open).toContain(`batch-burst ${BATCH_BURST}`);
    expect(await close({ kind: 'batch-burst', subject: BATCH_BURST, evidence: 11 })).toStrictEqual({ ok: true });
    expect((await view()).open).not.toContain(`batch-burst ${BATCH_BURST}`);
  });

  it('refuses a bad input and writes nothing', async () => {
    for (const input of [
      undefined,
      { kind: 'nope', subject: H_REFUSED, evidence: 3 },
      { kind: 'refused-joins', subject: 'short', evidence: 3 },
      { kind: 'refused-joins', subject: BATCH_BURST, evidence: 3 },
      { kind: 'batch-burst', subject: H_REFUSED, evidence: 11 },
      { kind: 'refused-joins', subject: H_REFUSED, evidence: -1 },
      { kind: 'refused-joins', subject: H_REFUSED, evidence: 1.5 },
      { kind: 'refused-joins', subject: H_REFUSED, evidence: '3' },
      { kind: 'refused-joins', subject: H_REFUSED, evidence: 2_147_483_648 },
    ]) {
      expect(await close(input)).toStrictEqual({ ok: false, reason: 'bad-input' });
    }
    expect(await db.watchClosed.count()).toBe(0);
  });

  it('needs a step-up from the last 5 minutes', async () => {
    clock += STEP_UP_MS;
    expect(await close({ kind: 'refused-joins', subject: H_REFUSED, evidence: 3 })).toStrictEqual({ ok: false, refused: 'stepup' });
    expect(await db.watchClosed.count()).toBe(0);
  });
});
