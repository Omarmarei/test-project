/**
 * The daily job's pushes (RELAY step 94f6b) through `dailyJob` on Postgres: the watch flags new
 * since the last run, the past week's digest once, and what the job remembers between runs
 * (`JobRun('daily').state`). The push is a fake that keeps the texts; nothing reaches ntfy.
 */
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import type { PrismaClient } from '../src/generated/prisma/client';
import { MemoryBlobStore } from '../src/server/blob-store';
import type { DailyDeps, DailyLimits } from '../src/server/daily';
import { DAILY_JOB, DAILY_LIMITS, dailyJob } from '../src/server/daily';
import { dailyPushes, flagHash, watchText } from '../src/server/daily-pushes';
import { createDb } from '../src/server/db';
import { bundledConfig } from '../src/server/live-config';
import type { AlertPush } from '../src/server/ntfy-alert';
import type { Stored } from '../src/server/stored';
import { readStored } from '../src/server/stored';

const url = inject('databaseUrl');
let client: PrismaClient;
let raw: pg.Client;

const DAY = 86_400_000;
// 08:00 in Cairo on Sunday 7 March 2027 (UTC+2): the past week is 28 February to 6 March.
const SUNDAY = Date.UTC(2027, 2, 7, 6, 0);
const at = (text: string): Date => new Date(`${text}Z`);
let clock: number;
let pushed: string[];
let logged: string[];

const TABLES = ['BuyerMail', 'WebOrder', 'Licence', 'Seat', 'Household', 'Voucher', 'TvCountry', 'Trial', 'PaymentIssue', 'TelemetryEvent', 'DailyStat', 'JobRun'];

const fakePush: AlertPush = {
  push: (text) => {
    pushed.push(text);
    return Promise.resolve();
  },
};

const deps = (changes: Partial<DailyDeps> = {}): DailyDeps => ({
  db: () => client,
  mail: () => {
    throw new Error('no mail setup here');
  },
  now: () => clock,
  services: () => Promise.resolve({ blobs: 'up', limiter: 'up' }),
  config: () => Promise.resolve(bundledConfig()),
  blobs: () => new MemoryBlobStore({ now: () => clock }),
  samsung: () => {
    throw new Error('no Samsung licence here');
  },
  alert: () => fakePush,
  ...changes,
});
const run = async (changes: Partial<DailyDeps> = {}, limits: DailyLimits = DAILY_LIMITS): Promise<void> => {
  await dailyJob(deps(changes), 'https://lablo.example', limits);
};
const state = async (): Promise<unknown> => (await client.jobRun.findUnique({ where: { name: DAILY_JOB } }))?.state ?? null;

const household = (id: string, extra: object = {}) => ({ id, authHash: 'auth', createdAt: at('2026-12-01T00:00:00'), ...extra });
/** A licence that counts: only its holder raises a household's or a TV's flag (step 98c1). */
const held = (receiptHash: string, holder: { householdId: string } | { tvIdHash: string }) => ({ ...holder, kind: 'home', store: 'samsung', receiptHash, createdAt: at('2026-12-02T00:00:00') });
const trial = (tvIdHash: string, extra: object = {}) => ({ tvIdHash, secretHash: 'secret', platform: 'tizen', firstSeen: at('2026-12-01T00:00:00'), ...extra });

beforeAll(async () => {
  client = createDb(url);
  raw = new pg.Client({ connectionString: url });
  await raw.connect();
});

afterAll(async () => {
  for (const table of TABLES) await raw.query(`DELETE FROM "${table}"`);
  await client.$disconnect();
  await raw.end();
});

beforeEach(async () => {
  for (const table of TABLES) await raw.query(`DELETE FROM "${table}"`);
  clock = SUNDAY;
  pushed = [];
  logged = [];
  const keep = (...parts: unknown[]): void => void logged.push(parts.map(String).join(' '));
  vi.spyOn(console, 'info').mockImplementation(keep);
  vi.spyOn(console, 'warn').mockImplementation(keep);
  vi.spyOn(console, 'error').mockImplementation(keep);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the week’s digest', () => {
  beforeEach(async () => {
    await client.household.create({ data: household('h94f6b-a') });
    // First seen in the week, its last check the Saturday: an active TV on 1.1.0.
    await client.trial.create({ data: trial('t94f6b-a', { firstSeen: at('2027-03-01T10:00:00'), lastCheckAt: at('2027-03-06T10:00:00'), lastAppVersion: '1.1.0' }) });
    await client.licence.createMany({
      data: [
        { householdId: 'h94f6b-a', kind: 'one', store: 'paymentwall', receiptHash: 'r94f6b-1', createdAt: at('2027-03-01T12:00:00'), amount: '49.99', currency: 'SAR', usd: '13.33', country: 'SA', channel: 'web' },
        { householdId: 'h94f6b-a', kind: 'home', store: 'paymentwall', receiptHash: 'r94f6b-2', createdAt: at('2027-03-02T12:00:00'), refundedAt: at('2027-03-03T12:00:00'), usd: '24.99', country: 'AE', channel: 'lg' },
      ],
    });
    await client.paymentIssue.createMany({
      data: [
        { kind: 'blocked', store: 'samsung', refHash: 'x94f6b-1', at: at('2027-03-04T12:00:00') },
        // Before the week: on the red list, not new in it.
        { kind: 'under_floor', store: 'paymentwall', refHash: 'x94f6b-2', at: at('2027-02-20T12:00:00') },
      ],
    });
  });

  it('pushes the past Sunday-to-Saturday week once, from Sunday’s run, after the totals it reads', async () => {
    await run();
    const daysLeft = Math.floor((bundledConfig().doc.expiresAt - SUNDAY) / DAY);
    expect(pushed).toStrictEqual([
      [
        'Lablo week 2027-02-28 to 2027-03-06',
        'Sales: 2 (lg 1, web 1), US$38.32',
        'Refunds: 1 (50.0% of sales), US$24.99',
        'Trials: 1; 0 of the 1 TVs first seen that week have bought',
        'Crashes: 0',
        'Active TVs: 1; top version tizen 1.1.0 (100.0%)',
        `Config: ${daysLeft} days left`,
        'New red-list items: 1',
      ].join('\n'),
    ]);
    // The cron may call twice: the second run, and the week's other days, push nothing.
    clock = SUNDAY + 3_600_000;
    await run();
    clock = SUNDAY + DAY;
    await run();
    expect(pushed).toHaveLength(1);
    expect(await state()).toMatchObject({ digest: '2027-02-28' });
  });

  it('pushes the next week’s on the next Sunday, and a week whose Sunday run was missed on the next run', async () => {
    await run();
    clock = SUNDAY + 7 * DAY;
    await run();
    expect(pushed.map((text) => text.split('\n')[0])).toStrictEqual(['Lablo week 2027-02-28 to 2027-03-06', 'Lablo week 2027-03-07 to 2027-03-13']);
    // No run on Sunday 21 March: Monday's pushes that week.
    clock = SUNDAY + 15 * DAY;
    await run();
    expect(pushed.map((text) => text.split('\n')[0])).toStrictEqual(['Lablo week 2027-02-28 to 2027-03-06', 'Lablo week 2027-03-07 to 2027-03-13', 'Lablo week 2027-03-14 to 2027-03-20']);
  });
});

describe('the watch flags', () => {
  beforeEach(async () => {
    await client.household.createMany({
      data: [
        household('h94f6b-w1', { refusedJoins: 3, lastRefusedJoinAt: at('2027-03-06T10:00:00') }),
        // Frozen already: remembered, not pushed.
        household('h94f6b-w2', { refusedJoins: 3, lastRefusedJoinAt: at('2027-03-06T10:00:00'), frozenAt: at('2027-03-06T11:00:00') }),
      ],
    });
    await client.trial.create({ data: trial('t94f6b-w1', { failedCodes: 5, failedTryAt: at('2027-03-06T10:00:00') }) });
    await client.licence.createMany({ data: [held('r98c1-w1', { householdId: 'h94f6b-w1' }), held('r98c1-w2', { householdId: 'h94f6b-w2' }), held('r98c1-t1', { tvIdHash: 't94f6b-w1' })] });
  });

  it('pushes the flags not seen in the last run, counted by kind, once; the state keeps hashes, never a subject', async () => {
    await run();
    expect(pushed[0]).toBe(watchText(['refused-joins', 'failed-codes']));
    expect(pushed[0]).toBe("Lablo watch: 2 new flags (refused-joins 1, failed-codes 1). Look at the panel's watch page.");
    const kept = await state();
    expect(kept).toStrictEqual({ watch: [flagHash('refused-joins', 'h94f6b-w1'), flagHash('refused-joins', 'h94f6b-w2'), flagHash('failed-codes', 't94f6b-w1')].sort(), digest: '2027-02-28', stored: { database: 0, blobs: 0 } });
    expect(JSON.stringify(kept)).not.toMatch(/94f6b/);
    expect(pushed.join('\n')).not.toMatch(/94f6b/);
    // The same flags the next day: nothing; a new one: only it.
    clock = SUNDAY + DAY;
    await run();
    expect(pushed).toHaveLength(2);
    // (One with no licence raises none.)
    await client.household.createMany({ data: [household('h94f6b-w3', { refusedJoins: 4, lastRefusedJoinAt: at('2027-03-07T10:00:00') }), household('h94f6b-w4', { refusedJoins: 4, lastRefusedJoinAt: at('2027-03-07T10:00:00') })] });
    await client.licence.create({ data: held('r98c1-w3', { householdId: 'h94f6b-w3' }) });
    clock = SUNDAY + 2 * DAY;
    await run();
    expect(pushed.slice(2)).toStrictEqual(["Lablo watch: 1 new flag (refused-joins 1). Look at the panel's watch page."]);
  });

  it('pushes a flag again once it went away and came back', async () => {
    await run();
    await client.household.update({ where: { id: 'h94f6b-w1' }, data: { refusedJoins: 0 } });
    clock = SUNDAY + DAY;
    await run();
    await client.household.update({ where: { id: 'h94f6b-w1' }, data: { refusedJoins: 3 } });
    clock = SUNDAY + 2 * DAY;
    await run();
    expect(pushed.slice(2)).toStrictEqual(["Lablo watch: 1 new flag (refused-joins 1). Look at the panel's watch page."]);
  });
});

describe('what is stored (step 98d2)', () => {
  const GB = 1_000_000_000;
  const sizes = (database: number, blobs = 0): Stored => ({ database, telemetry: 0, blobs });
  /** The pushes of a run that found `stored`, the week's digest left out. */
  async function pushesAt(stored: Stored | null): Promise<string[]> {
    const before = pushed.length;
    await dailyPushes({ db: client, alert: fakePush, now: clock, configExpiresAt: null, stored });
    return pushed.slice(before).filter((text) => !text.startsWith('Lablo week'));
  }

  it('is pushed once at each share, and again only after it fell below; a run that couldn’t read it changes nothing', async () => {
    await run();
    expect(await pushesAt(sizes(0.4 * GB))).toStrictEqual([]);
    const half = await pushesAt(sizes(0.5 * GB));
    expect(half).toHaveLength(1);
    expect(half[0]).toContain('over 50% of');
    expect(await state()).toMatchObject({ stored: { database: 50, blobs: 0 } });
    expect(await pushesAt(sizes(0.6 * GB))).toStrictEqual([]);
    expect(await pushesAt(null)).toStrictEqual([]);
    expect(await state()).toMatchObject({ stored: { database: 50, blobs: 0 } });
    expect((await pushesAt(sizes(0.9 * GB)))[0]).toContain('over 80% of');
    expect(await pushesAt(sizes(0.6 * GB))).toStrictEqual([]);
    // Back over 80% after it fell under it, and the files on their own.
    expect(await pushesAt(sizes(0.9 * GB, 5 * GB))).toHaveLength(1);
    expect(await pushesAt(sizes(0.9 * GB, 5 * GB))).toStrictEqual([]);
    expect(await state()).toMatchObject({ stored: { database: 80, blobs: 50 } });
  });

  it('is read by the job itself: the database, its telemetry, and the files by their rows', async () => {
    const row = (lookupId: string, size: number) => ({ lookupId, writeTokenHash: 'w', size, updatedAt: new Date(SUNDAY), createdAt: new Date(SUNDAY) });
    await client.backup.deleteMany({});
    await client.syncSlot.deleteMany({});
    try {
      await client.backup.createMany({ data: [row('b98d2-1', 2_000_000_000), row('b98d2-2', 2_000_000_000)] });
      await client.household.create({ data: household('h98d2') });
      await client.syncSlot.create({ data: { householdId: 'h98d2', slot: 's', rev: 1, blob: 'b', size: 1_500_000_000, updatedAt: new Date(SUNDAY) } });
      const stored = await readStored(client);
      expect(stored.blobs).toBe(5_500_000_000);
      expect(stored.telemetry).toBeGreaterThan(0);
      expect(stored.database).toBeGreaterThan(stored.telemetry);
      await run();
      expect(pushed[0]).toBe('Lablo storage (runbook web.md, "Near a plan\'s limit"):\nthe backups and sync: 5.5 GB, over 50% of the plan\'s 10.0 GB');
      expect((await client.jobRun.findUniqueOrThrow({ where: { name: DAILY_JOB } })).counts).toMatchObject({ stored: { blobs: 5_500_000_000 } });
    } finally {
      await client.backup.deleteMany({});
      await client.syncSlot.deleteMany({});
    }
  });
});

describe('a push that can’t go, or no pushes', () => {
  beforeEach(async () => {
    await client.household.create({ data: household('h94f6b-n1', { refusedJoins: 3, lastRefusedJoinAt: at('2027-03-06T10:00:00') }) });
    await client.licence.create({ data: held('r98c1-n1', { householdId: 'h94f6b-n1' }) });
  });

  it('with no push set up logs each by the reason, and the state moves on: the next run pushes nothing again', async () => {
    await run({ alert: () => 'LABLO_ALERT_NTFY_URL is not set' });
    expect(logged).toContain('daily: the watch was not pushed (LABLO_ALERT_NTFY_URL is not set)');
    expect(logged).toContain('daily: the digest was not pushed (LABLO_ALERT_NTFY_URL is not set)');
    expect(await state()).toMatchObject({ watch: [flagHash('refused-joins', 'h94f6b-n1')], digest: '2027-02-28' });
    await run();
    expect(pushed).toStrictEqual([]);
  });

  it('logs a failed push by its error’s kind, never retried', async () => {
    const failing: AlertPush = { push: () => Promise.reject(Object.assign(new Error('ntfy said 429 for https://ntfy.sh/secret-topic'), { code: 'NTFY_HTTP_429' })) };
    await run({ alert: () => failing });
    expect(logged).toContain('daily: the watch push failed (NTFY_HTTP_429)');
    expect(logged).toContain('daily: the digest push failed (NTFY_HTTP_429)');
    expect(logged.join('\n')).not.toContain('secret-topic');
    await run();
    expect(pushed).toStrictEqual([]);
  });

  it('pushes nothing and keeps no state without a push dependency, or past the totals’ time; a failure ends only the pushes', async () => {
    await run({ alert: undefined });
    expect(await state()).toBeNull();
    await run({}, { ...DAILY_LIMITS, statsMs: 0 });
    expect(pushed).toStrictEqual([]);
    expect(await state()).toBeNull();
    await run({
      alert: () => {
        throw new TypeError('no push here');
      },
    });
    expect(logged).toContain('daily: the pushes failed (TypeError)');
    expect(await client.jobRun.findUnique({ where: { name: DAILY_JOB } })).toMatchObject({ ok: true, state: null });
    expect(pushed).toStrictEqual([]);
  });
});
