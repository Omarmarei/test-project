import type { HomeFacts, MainDb, RedItem, RedKind } from '@lablo/web/admin';
import { RED_KINDS, WATCH_THRESHOLDS, createMainDb, homeFacts, upgradesAlone } from '@lablo/web/admin';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import * as actions from '../src/app/actions';
import { PrismaClient } from '../src/generated/prisma/client';
import type { AdminDb } from '../src/server/db';
import type { PasskeyDeps } from '../src/server/factors';
import { createSession } from '../src/server/factors';
import { homeView } from '../src/server/home';
import { secretHash } from '../src/server/secrets';
import { SESSION_COOKIE, STEP_UP_MS } from '../src/server/session';
import { watchView } from '../src/server/watch';
import { MAIN_ROLE, RUNTIME_ROLE } from './admin-db';

/**
 * The home (RELAY step 94f3) against both real databases: each fact from seeded rows in the main
 * database (read as `lablo_admin`, in sessions that refuse any write), and the red list's Close
 * through its action into the panel's own `WatchClosed`. The seeds sit in January 2032 (Cairo is
 * UTC+2 then), far from the other files' clocks, at both sides of Cairo's midnight (review line 3).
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

function readOnlyAs(url: string, role: string): string {
  const parsed = new URL(url);
  parsed.searchParams.set('options', `-c role=${role} -c default_transaction_read_only=on`);
  return parsed.toString();
}

let adminOwner: pg.Client;
let pool: pg.Pool;
let db: AdminDb;
let deps: PasskeyDeps;
let owner: MainDb;
let reader: MainDb;
let cookie = '';
let mark = 0n;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** 11:00 in Cairo on 14 January 2032: today is the 14th, its midnight 22:00 UTC on the 13th. */
const START = Date.UTC(2032, 0, 14, 9, 0, 0);
let clock = START;
const utc = (day: number, hour: number, minute: number) => new Date(Date.UTC(2032, 0, day, hour, minute));
/** 23:59 and 00:01 in Cairo around the 14th's midnight, and the same around the 13th's. */
const YESTERDAY_LATE = utc(13, 21, 59);
const TODAY_EARLY = utc(13, 22, 1);
const YESTERDAY_EARLY = utc(12, 22, 1);
const BEFORE = utc(12, 21, 59);
const SITE = { origin: 'https://joudy.lablo.example', rpID: 'joudy.lablo.example' };

const key = (tag: string, fill: string) => `${tag}${fill.repeat(43 - tag.length)}`;
const TV_Y = key('hy', 'Y');
const TV_T = key('ht', 'T');
const TV_B = key('hb', 'B');
const TV_ALONE = key('ha', 'A');
const TV_WITH = key('hw', 'W');
const H_ALONE = key('hA', 'A');
const H_WITH = key('hW', 'W');
const H_REFUNDED_ONE = key('hR', 'R');
const TVS = [TV_Y, TV_T, TV_B, TV_ALONE, TV_WITH];
const HOUSEHOLDS = [H_ALONE, H_WITH, H_REFUNDED_ONE];
const ORDERS = ['hm-fail', 'hm-sent', 'hm-new', 'hm-paid'];
const REFS = ['hr-twice', 'hr-applied', 'hr-floor', 'hr-cancelled', 'hr-blocked', 'hr-order', 'hr-late', 'hr-asked'].map((tag) => key(tag, 'r'));
const INSTALL = 'home-test-install';
const VOUCHER = key('hv', 'v');

/** The seeded rows' ids, filled by `seed`. */
let ids: Record<string, string> = {};

async function clear(): Promise<void> {
  await owner.paymentIssue.deleteMany({ where: { refHash: { in: REFS } } });
  await owner.buyerMail.deleteMany({ where: { orderId: { in: ORDERS } } });
  await owner.webOrder.deleteMany({ where: { id: { in: ORDERS } } });
  await owner.licence.deleteMany({ where: { OR: [{ tvIdHash: { in: TVS } }, { householdId: { in: HOUSEHOLDS } }] } });
  await owner.voucher.deleteMany({ where: { codeHash: VOUCHER } });
  await owner.household.deleteMany({ where: { id: { in: HOUSEHOLDS } } });
  await owner.trial.deleteMany({ where: { tvIdHash: { in: TVS } } });
  await owner.telemetryEvent.deleteMany({ where: { installId: INSTALL } });
  await owner.jobRun.deleteMany({ where: { name: 'daily' } });
}

async function seed(): Promise<void> {
  await clear();
  const trial = (tvIdHash: string, firstSeen: Date) => ({ tvIdHash, secretHash: 'secret', platform: 'tizen', firstSeen });
  // TV_B tried as many codes as raise the watch's `failed-codes` flag.
  await owner.trial.createMany({
    data: [trial(TV_Y, YESTERDAY_LATE), trial(TV_T, TODAY_EARLY), { ...trial(TV_B, BEFORE), failedCodes: WATCH_THRESHOLDS['failed-codes'], failedTryAt: BEFORE }, trial(TV_ALONE, BEFORE), trial(TV_WITH, BEFORE)],
  });
  await owner.household.createMany({ data: HOUSEHOLDS.map((id) => ({ id, authHash: 'auth', createdAt: BEFORE })) });
  await owner.voucher.create({ data: { codeHash: VOUCHER, kind: 'one', maxUses: 1, uses: 1, createdAt: BEFORE } });
  let receipt = 0;
  const licence = async (data: { readonly kind: string; readonly store: string; readonly createdAt: Date; readonly tvIdHash?: string; readonly householdId?: string; readonly refundedAt?: Date; readonly voucherHash?: string; readonly receiptHash?: string }): Promise<string> =>
    (await owner.licence.create({ data: { receiptHash: key(`hl${(receipt += 1)}`, 'x'), ...data }, select: { id: true } })).id.toString();
  ids = {
    // Sales: Samsung's at 00:01 today (first refused, then applied, and refunded on the desk this morning), Paymentwall's at 23:59 yesterday; a voucher's is no sale.
    samsung: await licence({ kind: 'one', store: 'samsung', createdAt: TODAY_EARLY, tvIdHash: TV_T, refundedAt: utc(14, 8, 0), receiptHash: REFS[1]! }),
    samsungBefore: await licence({ kind: 'home', store: 'samsung', createdAt: BEFORE, tvIdHash: TV_B, refundedAt: BEFORE }),
    samsungKept: await licence({ kind: 'one', store: 'samsung', createdAt: BEFORE, tvIdHash: TV_T }),
    // Cancelled at Samsung: the daily job ended it and kept its issue (step 98c3).
    ended: await licence({ kind: 'one', store: 'samsung', createdAt: BEFORE, tvIdHash: TV_T, refundedAt: BEFORE, receiptHash: REFS[3]! }),
    paymentwall: await licence({ kind: 'one', store: 'paymentwall', createdAt: YESTERDAY_LATE, tvIdHash: TV_Y }),
    voucher: await licence({ kind: 'one', store: 'voucher', createdAt: TODAY_EARLY, tvIdHash: TV_B, voucherHash: VOUCHER }),
    // Upgrades: alone (a household's, a TV's own, one beside a refunded One) and not (beside a One).
    hAlone: await licence({ kind: 'upgrade', store: 'paymentwall', createdAt: BEFORE, householdId: H_ALONE }),
    hWith: await licence({ kind: 'upgrade', store: 'paymentwall', createdAt: BEFORE, householdId: H_WITH }),
    hWithOne: await licence({ kind: 'one', store: 'paymentwall', createdAt: BEFORE, householdId: H_WITH }),
    hRefunded: await licence({ kind: 'upgrade', store: 'paymentwall', createdAt: BEFORE, householdId: H_REFUNDED_ONE }),
    hRefundedOne: await licence({ kind: 'one', store: 'paymentwall', createdAt: BEFORE, householdId: H_REFUNDED_ONE, refundedAt: BEFORE }),
    tvAlone: await licence({ kind: 'upgrade', store: 'paymentwall', createdAt: BEFORE, tvIdHash: TV_ALONE }),
    tvWith: await licence({ kind: 'upgrade', store: 'paymentwall', createdAt: BEFORE, tvIdHash: TV_WITH }),
    tvWithOne: await licence({ kind: 'one', store: 'paymentwall', createdAt: BEFORE, tvIdHash: TV_WITH }),
  };
  // Orders: three unpaid with their code mails (failing twice, sent after a failure, never tried), one paid this morning.
  await owner.webOrder.createMany({
    data: [
      ...ORDERS.slice(0, 3).map((id) => ({ id, kind: 'one', codeHash: key(id, 'c'), createdAt: BEFORE })),
      { id: 'hm-paid', kind: 'one', codeHash: key('hm-paid', 'c'), createdAt: BEFORE, refHash: REFS[6]!, paidAt: utc(14, 8, 0) },
    ],
  });
  const mail = (orderId: string, extra: object) => ({ id: key(orderId, 'm'), email: 'buyer@example.com', lang: 'en', orderId, createdAt: BEFORE, ...extra });
  await owner.buyerMail.createMany({ data: [mail('hm-fail', { mailTries: 2 }), mail('hm-sent', { mailTries: 1, mailedAt: BEFORE }), mail('hm-new', {})] });
  const issue = async (kind: string, store: string, refHash: string, owners: { readonly householdId?: string; readonly tvIdHash?: string; readonly amount?: string; readonly currency?: string } = {}): Promise<string> =>
    (await owner.paymentIssue.create({ data: { kind, store, refHash, at: YESTERDAY_EARLY, ...owners }, select: { id: true } })).id.toString();
  ids.twice = await issue('paid_twice', 'paymentwall', REFS[0]!);
  ids.blocked = await issue('blocked', 'samsung', REFS[4]!, { householdId: H_WITH });
  ids.floor = await issue('under_floor', 'paymentwall', REFS[2]!, { tvIdHash: TV_Y });
  ids.cancelled = await issue('samsung_cancelled', 'samsung', REFS[3]!, { tvIdHash: TV_T });
  // Off the list by themselves: refused first, then applied and refunded on the desk; refused and asked back, then cancelled at Samsung.
  await issue('blocked', 'samsung', REFS[1]!, { tvIdHash: TV_T });
  await issue('refund_asked', 'samsung', REFS[3]!, { tvIdHash: TV_T });
  await issue('blocked', 'samsung', REFS[3]!, { tvIdHash: TV_T });
  const price = { amount: '93.50', currency: 'SAR' };
  ids.order = await issue('unknown_order', 'paymentwall', REFS[5]!, price);
  ids.late = await issue('paid_late', 'paymentwall', REFS[6]!, price);
  ids.asked = await issue('refund_asked', 'samsung', REFS[7]!, { householdId: H_WITH, tvIdHash: TV_WITH, ...price });
  // Crashes: one at 00:01 today, one at 23:59 yesterday, one the day before; a stall is no crash.
  const event = (kind: string, receivedAt: Date) => ({ installId: INSTALL, kind, platform: 'tizen', appVersion: '1.1.0', data: {}, at: receivedAt, receivedAt });
  await owner.telemetryEvent.createMany({ data: [event('crash', TODAY_EARLY), event('crash', YESTERDAY_LATE), event('crash', BEFORE), event('stall', TODAY_EARLY)] });
}

beforeAll(async () => {
  adminOwner = new pg.Client({ connectionString: adminUrl });
  await adminOwner.connect();
  pool = new pg.Pool({ connectionString: adminUrl, max: 2 });
  pool.on('connect', (client) => {
    void client.query(`SET ROLE ${RUNTIME_ROLE}`);
  });
  db = new PrismaClient({ adapter: new PrismaPg(pool) });
  deps = { db, totpKey: new Uint8Array(32), site: SITE, alert: () => Promise.resolve(), now: () => clock };
  owner = createMainDb(mainUrl);
  reader = createMainDb(readOnlyAs(mainUrl, MAIN_ROLE));
});

afterAll(async () => {
  await clear();
  await db.$disconnect();
  await pool.end().catch(() => undefined);
  await adminOwner.end();
  await owner.$disconnect();
  await reader.$disconnect();
});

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

/** The subjects this file seeded for `kind`: issues and licences are numbered apart, so each kind checks its own. */
function seeded(kind: RedKind): readonly string[] {
  if (kind === 'red-code-mail') return ORDERS.map((order) => key(order, 'm'));
  const issues = [ids.twice, ids.blocked, ids.floor, ids.cancelled, ids.order, ids.late, ids.asked];
  const licences = Object.entries(ids).flatMap(([name, id]) => (['twice', 'blocked', 'floor', 'cancelled', 'order', 'late', 'asked'].includes(name) ? [] : [id]));
  return kind === 'red-samsung-refund' || kind === 'red-upgrade-alone' ? licences : (issues as string[]);
}
/** This file's red items (the shared database holds the other files' too). */
const mine = (items: readonly RedItem[]): RedItem[] => items.filter((item) => seeded(item.kind).includes(item.subject));
const red = (facts: HomeFacts, kind: RedKind): RedItem[] => mine(facts.red[kind]);

const NOTED = {
  services: { blobs: 'down', limiter: 'up' },
  mail: { day: '2032-01-14', today: 57, dayCap: 100, monthCap: 3000 },
  config: { source: 'release', releaseId: 'rel-1', issuedAt: START - 10 * DAY, expiresAt: START + 20 * DAY + HOUR, tokenKeys: 2 },
};
const run = (data: { readonly startedAt: Date; readonly finishedAt?: Date | null; readonly ok?: boolean | null; readonly counts?: object; readonly error?: string }) =>
  owner.jobRun.create({ data: { name: 'daily', finishedAt: null, ok: null, ...data } });

describe('the daily job’s last run and the countdown', () => {
  it('says the job never ran when there is no row', async () => {
    expect(await homeFacts(reader, START)).toMatchObject({ job: null, countdown: null });
  });

  it('shows a run that ended well with what it noted, and the config’s days left (red under 30)', async () => {
    await run({ startedAt: new Date(START - 2 * HOUR), finishedAt: new Date(START - 2 * HOUR + 30_000), ok: true, counts: { codesExpired: 0, ...NOTED } });
    const facts = await homeFacts(reader, START);
    expect(facts.job).toStrictEqual({ startedAt: START - 2 * HOUR, finishedAt: START - 2 * HOUR + 30_000, ok: true, error: null, stale: false, red: false, services: NOTED.services, mail: NOTED.mail });
    expect(facts.countdown).toStrictEqual({ ...NOTED.config, daysLeft: 20, red: true });
    // 30 days left is not red; 29 is; past the date, negative.
    expect((await homeFacts(reader, START - 10 * DAY)).countdown).toMatchObject({ daysLeft: 30, red: false });
    expect((await homeFacts(reader, START + 10 * DAY)).countdown).toMatchObject({ daysLeft: 10, red: true });
    expect((await homeFacts(reader, START + 21 * DAY)).countdown).toMatchObject({ daysLeft: -1, red: true });
  });

  it('is red when the run is older than 26 hours, failed, or never ended', async () => {
    await run({ startedAt: new Date(START - 26 * HOUR), finishedAt: new Date(START - 26 * HOUR), ok: true, counts: NOTED });
    expect((await homeFacts(reader, START)).job).toMatchObject({ stale: false, red: false });
    expect((await homeFacts(reader, START + 1)).job).toMatchObject({ stale: true, red: true });
    await owner.jobRun.update({ where: { name: 'daily' }, data: { ok: false, counts: undefined, error: 'DB_GONE' } });
    expect((await homeFacts(reader, START - 25 * HOUR)).job).toMatchObject({ ok: false, error: 'DB_GONE', stale: false, red: true });
    await owner.jobRun.update({ where: { name: 'daily' }, data: { ok: null, finishedAt: null, error: null } });
    expect((await homeFacts(reader, START - 25 * HOUR)).job).toMatchObject({ ok: null, finishedAt: null, red: true });
  });

  it('notes nothing for a run whose counts carry no services, mail or config (before step 94f3)', async () => {
    await run({ startedAt: new Date(START - HOUR), finishedAt: new Date(START - HOUR), ok: true, counts: { codesExpired: 1, mailsToday: null } });
    expect(await homeFacts(reader, START)).toMatchObject({ job: { ok: true, red: false, services: null, mail: null }, countdown: null });
  });
});

describe('today and yesterday (Cairo days)', () => {
  it('counts TVs first seen, sales (one per sale), refunds and crashes on each side of Cairo’s midnight', async () => {
    const facts = await homeFacts(reader, START);
    expect([facts.today, facts.yesterday]).toStrictEqual(['2032-01-14', '2032-01-13']);
    // Today: TV_T; Samsung's sale and the paid order (the voucher's licence is no sale); Samsung's refund; one crash.
    expect(facts.totals.today).toStrictEqual({ trials: 1, sales: 2, refunds: 1, crashes: 1 });
    // Yesterday: TV_Y at 23:59; Paymentwall's at 23:59; one crash at 23:59 (the 00:01 seeds are today's).
    expect(facts.totals.yesterday).toStrictEqual({ trials: 1, sales: 1, refunds: 0, crashes: 1 });
  });
});

describe('the red list', () => {
  it('lists each kind from its rows, and nothing else of this file', async () => {
    const facts = await homeFacts(reader, START);
    expect(red(facts, 'red-code-mail')).toStrictEqual([{ kind: 'red-code-mail', subject: key('hm-fail', 'm'), at: BEFORE.getTime(), link: '/order/hm-fail', note: '2 tries, code expired' }]);
    const issueAt = YESTERDAY_EARLY.getTime();
    expect(red(facts, 'red-paid-twice')).toStrictEqual([{ kind: 'red-paid-twice', subject: ids.twice, at: issueAt, link: null, note: `paymentwall ${REFS[0]!.slice(0, 8)}` }]);
    expect(red(facts, 'red-blocked')).toStrictEqual([{ kind: 'red-blocked', subject: ids.blocked, at: issueAt, link: `/household/${H_WITH}`, note: `samsung ${REFS[4]!.slice(0, 8)}` }]);
    expect(red(facts, 'red-unknown-order')).toStrictEqual([{ kind: 'red-unknown-order', subject: ids.order, at: issueAt, link: null, note: `paymentwall ${REFS[5]!.slice(0, 8)}, 93.50 SAR` }]);
    expect(red(facts, 'red-paid-late')).toStrictEqual([{ kind: 'red-paid-late', subject: ids.late, at: issueAt, link: '/order/hm-paid', note: `paymentwall ${REFS[6]!.slice(0, 8)}, 93.50 SAR` }]);
    expect(red(facts, 'red-refund-asked')).toStrictEqual([{ kind: 'red-refund-asked', subject: ids.asked, at: issueAt, link: `/household/${H_WITH}`, note: `samsung ${REFS[7]!.slice(0, 8)}, 93.50 SAR` }]);
    expect(red(facts, 'red-under-floor')).toStrictEqual([{ kind: 'red-under-floor', subject: ids.floor, at: issueAt, link: `/tv/${TV_Y}`, note: `paymentwall ${REFS[2]!.slice(0, 8)}` }]);
    // A sale Samsung cancelled ended by itself (step 98c3): neither its issue nor its licence is listed.
    expect(Object.keys(facts.red)).toStrictEqual(['red-refund-asked', 'red-code-mail', 'red-paid-twice', 'red-unknown-order', 'red-paid-late', 'red-samsung-refund', 'red-upgrade-alone', 'red-blocked', 'red-under-floor']);
    expect(red(facts, 'red-samsung-refund')).toStrictEqual([{ kind: 'red-samsung-refund', subject: ids.samsung, at: utc(14, 8, 0).getTime(), link: `/tv/${TV_T}`, note: 'one' }, { kind: 'red-samsung-refund', subject: ids.samsungBefore, at: BEFORE.getTime(), link: `/tv/${TV_B}`, note: 'home' }]);
    // Newest first: the TV's own, then the household beside a refunded One, then the household's.
    expect(red(facts, 'red-upgrade-alone').map((item) => [item.subject, item.link])).toStrictEqual([
      [ids.tvAlone, `/tv/${TV_ALONE}`],
      [ids.hRefunded, `/household/${H_REFUNDED_ONE}`],
      [ids.hAlone, `/household/${H_ALONE}`],
    ]);
  });

  it('finds the upgrades with no One as `upgradesAlone` does for the same rows (one rule)', async () => {
    const rows = await owner.licence.findMany({ where: { kind: 'upgrade', OR: [{ tvIdHash: { in: TVS } }, { householdId: { in: HOUSEHOLDS } }] } });
    const alone = await upgradesAlone(reader, rows);
    const facts = await homeFacts(reader, START);
    expect(new Set(red(facts, 'red-upgrade-alone').map((item) => item.subject))).toStrictEqual(new Set([...alone].map(String)));
  });

  it('lists a code mail that failed with its code still sealed, without "code expired"', async () => {
    await owner.buyerMail.update({ where: { id: key('hm-fail', 'm') }, data: { sealedCode: 'sealed', mailTries: 1 } });
    expect(red(await homeFacts(reader, START), 'red-code-mail')).toMatchObject([{ note: '1 try' }]);
  });
});

describe('Close', () => {
  const close = (input: unknown) => actions.closeRedAction(input);
  const view = () => homeView(db, reader, clock);
  const audits = async () =>
    (await adminOwner.query<{ target: string; outcome: string; reason: string | null; session: boolean }>(`SELECT a."target" AS target, a."outcome" AS outcome, a."reason" AS reason, a."sessionHash" = $1 AS session FROM "AdminAudit" AS a WHERE a."action" = 'red.close' AND a."id" > $2 ORDER BY a."id"`, [secretHash(cookie), mark.toString()])).rows;

  it('takes a closed item off the home for good, with its reason in the audit', async () => {
    const before = await view();
    expect(mine(before.red['red-paid-twice'].open).map((item) => item.subject)).toStrictEqual([ids.twice]);
    const open = before.red['red-paid-twice'].open.length;
    expect(await close({ kind: 'red-paid-twice', subject: ids.twice, reason: '  refunded in Paymentwall  ' })).toStrictEqual({ ok: true });
    const after = await view();
    expect(after.red['red-paid-twice']).toMatchObject({ closed: 1 });
    expect(after.red['red-paid-twice'].open).toHaveLength(open - 1);
    expect(mine(after.red['red-paid-twice'].open)).toStrictEqual([]);
    // The other kinds are untouched.
    for (const kind of RED_KINDS.filter((one) => one !== 'red-paid-twice')) expect(after.red[kind].closed).toBe(0);
    expect(await db.watchClosed.findUniqueOrThrow({ where: { kind_subject: { kind: 'red-paid-twice', subject: ids.twice! } } })).toStrictEqual({ kind: 'red-paid-twice', subject: ids.twice, evidence: 0, sessionHash: secretHash(cookie), closedAt: new Date(START) });
    expect(await audits()).toStrictEqual([
      { target: `red-paid-twice ${ids.twice}`, outcome: 'start', reason: 'refunded in Paymentwall', session: true },
      { target: `red-paid-twice ${ids.twice}`, outcome: 'ok', reason: 'refunded in Paymentwall', session: true },
    ]);
  });

  it('counts the abuse watch’s open flags beside the list, less the ones its page closed', async () => {
    const watch = await watchView(db, reader, clock);
    expect(watch.open.map((flag) => `${flag.kind} ${flag.subject}`)).toContain(`failed-codes ${TV_B}`);
    const got = await view();
    expect(got.watchOpen).toBe(watch.open.length);
    await db.watchClosed.create({ data: { kind: 'failed-codes', subject: TV_B, evidence: WATCH_THRESHOLDS['failed-codes'], sessionHash: secretHash(cookie), closedAt: new Date(START) } });
    expect((await view()).watchOpen).toBe(watch.open.length - 1);
  });

  it('refuses no reason, a reason over 500 characters, an unknown kind and a bad subject, writing nothing', async () => {
    expect(await close({ kind: 'red-paid-twice', subject: ids.twice, reason: '   ' })).toStrictEqual({ ok: false, reason: 'no-reason' });
    expect(await close({ kind: 'red-paid-twice', subject: ids.twice, reason: 'x'.repeat(501) })).toStrictEqual({ ok: false, reason: 'no-reason' });
    expect(await close({ kind: 'red-paid-twice', subject: ids.twice })).toStrictEqual({ ok: false, reason: 'no-reason' });
    for (const input of [null, 'red-paid-twice', { kind: 'removals', subject: ids.twice, reason: 'r' }, { kind: 'red-paid-twice', subject: 'a b', reason: 'r' }, { kind: 'red-paid-twice', subject: 'x'.repeat(65), reason: 'r' }, { kind: 'red-paid-twice', subject: 7, reason: 'r' }]) {
      expect(await close(input)).toStrictEqual({ ok: false, reason: 'bad-input' });
    }
    expect(await db.watchClosed.count()).toBe(0);
    expect(await audits()).toStrictEqual([]);
  });

  it('needs a step-up from the last 5 minutes', async () => {
    clock += STEP_UP_MS;
    expect(await close({ kind: 'red-paid-twice', subject: ids.twice, reason: 'r' })).toStrictEqual({ ok: false, refused: 'stepup' });
    expect(await db.watchClosed.count()).toBe(0);
  });
});
