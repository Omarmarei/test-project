import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import type { PrismaClient } from '../src/generated/prisma/client';
import { DAILY_JOB, DAILY_LIMITS, dailyJob } from '../src/server/daily';
import { addDays, cairoDayStart } from '../src/server/cairo-day';
import { aggregateDays, crashSignature, DAILY_METRICS, LIVE_METRICS, liveRows, STAT_KEYS_MAX, STATS_BACK_DAYS, statsDays } from '../src/server/daily-stats';
import { createDb } from '../src/server/db';
import { jobStarted } from '../src/server/job-run';
import { bundledConfig } from '../src/server/live-config';
import { MemoryBlobStore } from '../src/server/blob-store';

/**
 * The admin panel's daily totals (RELAY step 94f2) against a real Postgres: each metric from seeded
 * rows on Cairo days (seeds a minute either side of Cairo's midnight, which a UTC day would put on
 * the wrong side), one count per sale, which days a run writes, the identifier scan, the deadline,
 * and `JobRun('daily')`. The seeds sit in January 2031, far from the other files' clocks; the
 * snapshots with no time window (blocked TVs, frozen households) are read as differences.
 */

const url = inject('databaseUrl');
let client: PrismaClient;
let raw: pg.Client;

// 2031-01-20 08:00 in Cairo (winter, UTC+2): yesterday is 01-19, the day before 01-18.
const NOW = Date.UTC(2031, 0, 20, 6, 0);
const DAY = 86_400_000;
const hex = (n: number): string => randomBytes(n).toString('hex');
const b64 = (): string => randomBytes(32).toString('base64url');

interface Row {
  readonly day: string;
  readonly metric: string;
  readonly key: string;
  readonly count: number;
  readonly sum: string | null;
}

async function rows(where = ''): Promise<Row[]> {
  const { rows: got } = await raw.query<Row>(
    `SELECT to_char("day", 'YYYY-MM-DD') AS day, "metric", "key", "count", "sum"::text AS sum FROM "DailyStat" ${where} ORDER BY "day", "metric", "key"`,
  );
  return got;
}
const of = async (day: string, metric: string): Promise<Record<string, [number, string | null]>> =>
  Object.fromEntries((await rows(`WHERE "day" = '${day}' AND "metric" = '${metric}'`)).map((row) => [row.key, [row.count, row.sum]]));

/** Every id the seeds wrote, for the identifier scan. */
const ids: string[] = [];
const seen = <T extends string>(id: T): T => {
  ids.push(id);
  return id;
};

async function trial(platform: string, firstSeen: string, extra: { country?: string; lastCheckAt?: string; version?: string; blocked?: boolean } = {}): Promise<string> {
  const id = seen(b64());
  await raw.query('INSERT INTO "Trial" ("tvIdHash", "secretHash", "platform", "firstSeen", "country", "lastCheckAt", "lastAppVersion", "blockedAt") VALUES ($1, $2, $3, $4, $5, $6, $7, $8)', [
    id,
    b64(),
    platform,
    firstSeen,
    extra.country ?? null,
    extra.lastCheckAt ?? null,
    extra.version ?? null,
    extra.blocked === true ? firstSeen : null,
  ]);
  return id;
}

async function household(frozen = false): Promise<string> {
  const id = seen(b64());
  await raw.query('INSERT INTO "Household" ("id", "authHash", "frozenAt") VALUES ($1, $2, $3)', [id, b64(), frozen ? '2031-01-01T00:00:00Z' : null]);
  return id;
}

interface LicenceSeed {
  readonly store: 'paymentwall' | 'samsung' | 'fake' | 'voucher';
  readonly kind: string;
  readonly createdAt: string;
  readonly refundedAt?: string;
  readonly price?: [string, string];
  readonly usd?: string;
  readonly country?: string;
  readonly channel?: 'web' | 'lg';
  readonly voucher?: string;
}

async function licence(seed: LicenceSeed): Promise<void> {
  await raw.query(
    'INSERT INTO "Licence" ("householdId", "kind", "store", "receiptHash", "voucherHash", "createdAt", "refundedAt", "amount", "currency", "usd", "country", "channel") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)',
    [await household(), seed.kind, seed.store, seen(b64()), seed.voucher ?? null, seed.createdAt, seed.refundedAt ?? null, seed.price?.[0] ?? null, seed.price?.[1] ?? null, seed.usd ?? null, seed.country ?? null, seed.channel ?? null],
  );
}

async function voucher(kind: string, uses = 1): Promise<string> {
  const code = seen(b64());
  await raw.query('INSERT INTO "Voucher" ("codeHash", "kind", "maxUses", "uses") VALUES ($1, $2, $3, $4)', [code, kind, uses, uses]);
  return code;
}

/** A website order (paid when `paidAt` is given) and its code's voucher. */
async function order(kind: string, at: { paidAt?: string; refundedAt?: string }, price: [string, string], usd: string, country: string): Promise<string> {
  const code = await voucher(kind, 2);
  const id = seen(`o${hex(16)}`);
  await raw.query('INSERT INTO "WebOrder" ("id", "kind", "codeHash", "refHash", "paidAt", "refundedAt", "amount", "currency", "usd", "country") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)', [
    id,
    kind,
    code,
    at.paidAt === undefined && at.refundedAt === undefined ? null : seen(b64()),
    at.paidAt ?? null,
    at.refundedAt ?? null,
    price[0],
    price[1],
    usd,
    country,
  ]);
  return code;
}

async function event(installId: string, platform: string, version: string, kind: string, data: object, receivedAt: string): Promise<void> {
  await raw.query('INSERT INTO "TelemetryEvent" ("installId", "kind", "platform", "appVersion", "data", "at", "receivedAt") VALUES ($1, $2, $3, $4, $5, $6, $7)', [
    installId,
    kind,
    platform,
    version,
    JSON.stringify({ kind, at: Date.parse(receivedAt), ...data }),
    receivedAt,
    receivedAt,
  ]);
}

const STACK = (dir: string): string => `TypeError: x is undefined\n    at play (${dir}/main.js:1:2345)\n    at tick (${dir}/main.js:1:999)\n    at run (${dir}/vendor.js:2:10)\n    at deep (${dir}/main.js:9:9)`;

/** The seeds of the main test: two days (01-18, 01-19), two countries, refunds a day later, a telemetry day. */
async function seedDays(): Promise<void> {
  // Trials: 21:59 UTC is still that Cairo day, 22:01 UTC the next.
  await trial('tizen', '2031-01-18T21:59:00Z', { country: 'AE' });
  await trial('webos', '2031-01-18T22:01:00Z', { country: 'SA' });
  await trial('tizen', '2031-01-19T10:00:00Z', { country: 'AE' });
  await trial('webos', '2031-01-19T22:01:00Z', { country: 'SA' }); // Cairo's 01-20: today, not written.

  // Money.
  await licence({ store: 'paymentwall', channel: 'web', kind: 'one', createdAt: '2031-01-17T22:30:00Z', refundedAt: '2031-01-18T22:30:00Z', price: ['49.99', 'SAR'], usd: '13.33', country: 'SA' });
  await licence({ store: 'paymentwall', channel: 'lg', kind: 'home', createdAt: '2031-01-19T09:00:00Z', price: ['91.99', 'AED'], usd: '25.04', country: 'AE' });
  await licence({ store: 'paymentwall', kind: 'one', createdAt: '2031-01-19T09:00:00Z' });
  await licence({ store: 'samsung', kind: 'one', createdAt: '2031-01-19T09:00:00Z', price: ['12.99', 'USD'], usd: '12.99', country: 'US' });
  await licence({ store: 'fake', kind: 'one', createdAt: '2031-01-19T09:00:00Z', price: ['1.00', 'USD'] });
  await licence({ store: 'voucher', kind: 'one', createdAt: '2031-01-19T09:00:00Z', refundedAt: '2031-01-19T10:00:00Z', voucher: await voucher('one') });
  // A Home paid at 23:59 Cairo on 01-18; the desk refunds both licences its code gave on 01-19: one refund.
  const home = await order('home', { paidAt: '2031-01-18T21:59:00Z' }, ['99.99', 'SAR'], '26.66', 'SA');
  await licence({ store: 'voucher', kind: 'home', createdAt: '2031-01-18T22:30:00Z', refundedAt: '2031-01-19T08:00:00Z', voucher: home });
  await licence({ store: 'voucher', kind: 'home', createdAt: '2031-01-18T22:40:00Z', refundedAt: '2031-01-19T09:00:00Z', voucher: home });
  // A One paid and refunded on 01-19 by the pingback, which refunds its licence too: one refund.
  const one = await order('one', { paidAt: '2031-01-19T08:00:00Z', refundedAt: '2031-01-19T12:00:00Z' }, ['12.99', 'USD'], '12.99', 'US');
  await licence({ store: 'voucher', kind: 'one', createdAt: '2031-01-19T08:30:00Z', refundedAt: '2031-01-19T12:00:00Z', voucher: one });
  // An order never paid, and one whose refund came with no payment: no sale, no refund.
  await order('one', {}, ['12.99', 'USD'], '12.99', 'US');
  await order('one', { refundedAt: '2031-01-19T12:00:00Z' }, ['12.99', 'USD'], '12.99', 'US');

  // Telemetry on 01-19, received between 01-18 22:00 UTC and 01-19 21:59 UTC.
  const a = seen(b64().slice(0, 22));
  const b = seen(b64().slice(0, 22));
  await event(a, 'webos', '1.1.0', 'funnel', { step: 'install' }, '2031-01-18T22:01:00Z');
  await event(b, 'tizen', '1.0.2', 'funnel', { step: 'install' }, '2031-01-19T21:59:00Z');
  await event(b, 'tizen', '1.0.2', 'funnel', { step: 'first_play' }, '2031-01-19T22:01:00Z'); // 01-20
  await event(a, 'webos', '1.1.0', 'funnel', { step: 'first_play' }, '2031-01-18T21:59:00Z'); // 01-18
  await event(a, 'webos', '1.1.0', 'play_result', { engine: 'avplay', container: 'hls', mode: 'live', ttffMs: 900, error: null }, '2031-01-19T10:00:00Z');
  await event(a, 'webos', '1.1.0', 'play_result', { engine: 'avplay', container: 'hls', mode: 'live', ttffMs: 800, error: null }, '2031-01-19T10:01:00Z');
  await event(b, 'tizen', '1.0.2', 'play_result', { engine: 'html5', container: 'mp4', mode: 'vod', ttffMs: null, error: { kind: 'network', code: 'E1' } }, '2031-01-19T10:02:00Z');
  await event(a, 'webos', '1.1.0', 'stall', { recovered: true, attempts: 1 }, '2031-01-19T10:03:00Z');
  await event(a, 'webos', '1.1.0', 'stall', { recovered: true, attempts: 2 }, '2031-01-19T10:03:30Z');
  await event(b, 'tizen', '1.0.2', 'stall', { recovered: false, attempts: 4 }, '2031-01-19T10:04:00Z');
  // The same crash from two installs' paths, and another; a stack that names an address and the install.
  await event(a, 'webos', '1.1.0', 'crash', { where: 'main', stack: STACK('file:///media/developer/apps/usr/palm/applications/one') }, '2031-01-19T10:05:00Z');
  await event(a, 'webos', '1.1.0', 'crash', { where: 'main', stack: STACK('file:///opt/usr/apps/two/res/wgt') }, '2031-01-19T10:06:00Z');
  await event(b, 'tizen', '1.0.2', 'crash', { where: 'worker', stack: `Error: ${b} at http://192.0.2.7/x` }, '2031-01-19T10:07:00Z');
  await event(a, 'webos', '1.1.0', 'capability', { model: 'OLED-T', firmware: '1.0', chromium: 68, probes: { mse: true, hevc: false } }, '2031-01-19T10:08:00Z');
  await event(a, 'webos', '1.1.0', 'capability', { model: 'OLED-T', firmware: '1.0', chromium: 68, probes: { mse: true, hevc: false } }, '2031-01-19T11:08:00Z');
  await event(b, 'tizen', '1.0.2', 'capability', { model: 'QLED-T', firmware: '2.0', chromium: 56, probes: { mse: true } }, '2031-01-19T10:09:00Z');
  await event(b, 'tizen', '1.0.2', 'epg_match', { rate: '75-99' }, '2031-01-19T10:10:00Z');
  await event(a, 'webos', '1.1.0', 'epg_match', { rate: '0' }, '2031-01-19T10:11:00Z');
}

beforeAll(async () => {
  client = createDb(url);
  raw = new pg.Client({ connectionString: url });
  await raw.connect();
});

afterAll(async () => {
  await raw.query('DELETE FROM "DailyStat"');
  await raw.query('DELETE FROM "JobRun"');
  await raw.end();
  await client.$disconnect();
});

beforeEach(async () => {
  await raw.query('DELETE FROM "DailyStat"');
  await raw.query('DELETE FROM "JobRun"');
  await raw.query(`DELETE FROM "TelemetryEvent" WHERE "receivedAt" >= '2030-12-01'`);
  await raw.query(`DELETE FROM "Licence" WHERE "createdAt" >= '2030-12-01'`);
  await raw.query(`DELETE FROM "WebOrder" WHERE "createdAt" >= '2030-12-01' OR "paidAt" >= '2030-12-01' OR "refundedAt" >= '2030-12-01'`);
  await raw.query(`DELETE FROM "Trial" WHERE "firstSeen" >= '2030-12-01'`);
});

afterEach(() => vi.restoreAllMocks());

const never = (): boolean => false;

/** The client with one day's `metric` failing, as a database out of time would fail it. */
function failingAt(day: string, metric: string): PrismaClient {
  type Work = (tx: unknown) => Promise<unknown>;
  const over = (target: object, name: string, value: unknown): object => new Proxy(target, { get: (of, key) => (key === name ? value : (Reflect.get(of, key) as unknown)) });
  const transaction = (work: Work, options?: object): Promise<unknown> =>
    client.$transaction((tx) => {
      const write = (strings: TemplateStringsArray, ...values: unknown[]): Promise<number> =>
        values[0] === day && values[1] === metric ? Promise.reject(Object.assign(new Error('out of time'), { code: 'P2028' })) : tx.$executeRaw(strings, ...values);
      return work(over(tx, '$executeRaw', write));
    }, options);
  return over(client, '$transaction', transaction) as PrismaClient;
}

describe('a day’s totals (RELAY step 94f2)', () => {
  it('lists the metrics the CHECK allows, and refuses another', async () => {
    for (const metric of DAILY_METRICS) await raw.query('INSERT INTO "DailyStat" ("day", "metric", "count") VALUES ($1, $2, 0)', ['2031-02-01', metric]);
    await expect(raw.query('INSERT INTO "DailyStat" ("day", "metric", "count") VALUES ($1, $2, 0)', ['2031-02-01', 'installs'])).rejects.toMatchObject({ code: '23514', constraint: 'DailyStat_metric' });
  });

  it('counts the trials on Cairo’s days, by platform and country: 21:59 UTC on 01-18 is 01-18, 22:01 UTC is 01-19', async () => {
    await seedDays();
    expect(await aggregateDays(client, NOW, never)).toStrictEqual({ days: STATS_BACK_DAYS, failed: 0, left: 0, snapshots: true });
    expect(await of('2031-01-18', 'trials')).toStrictEqual({ 'tizen|AE': [1, null] });
    expect(await of('2031-01-19', 'trials')).toStrictEqual({ 'tizen|AE': [1, null], 'webos|SA': [1, null] });
    expect(await of('2031-01-20', 'trials')).toStrictEqual({});
  });

  it('counts each sale once (an order at its payment, never its code’s licences; no batch voucher, no fake store) and each refund once, on its own day', async () => {
    await seedDays();
    await aggregateDays(client, NOW, never);
    expect(await of('2031-01-18', 'sales')).toStrictEqual({ 'web|one|SA|SAR': [1, '49.990'], 'web|home|SA|SAR': [1, '99.990'] });
    expect(await of('2031-01-19', 'sales')).toStrictEqual({
      'lg|home|AE|AED': [1, '91.990'],
      'lg|one|-|-': [1, null],
      'samsung|one|US|USD': [1, '12.990'],
      'web|one|US|USD': [1, '12.990'],
    });
    expect(await of('2031-01-18', 'sales.usd')).toStrictEqual({ 'web|one|SA': [1, '13.330'], 'web|home|SA': [1, '26.660'] });
    expect(await of('2031-01-19', 'sales.usd')).toStrictEqual({ 'lg|home|AE': [1, '25.040'], 'lg|one|-': [1, null], 'samsung|one|US': [1, '12.990'], 'web|one|US': [1, '12.990'] });
    expect(await of('2031-01-18', 'refunds')).toStrictEqual({});
    expect(await of('2031-01-19', 'refunds')).toStrictEqual({ 'web|one|SA|SAR': [1, '49.990'], 'web|home|SA|SAR': [1, '99.990'], 'web|one|US|USD': [1, '12.990'] });
    expect(await of('2031-01-19', 'refunds.usd')).toStrictEqual({ 'web|one|SA': [1, '13.330'], 'web|home|SA': [1, '26.660'], 'web|one|US': [1, '12.990'] });
  });

  it('counts the website orders paid each day, gifts apart (step 94f4): the buyer’s mail says gift; no mail is the buyer’s own', async () => {
    await seedDays();
    const gift = await order('one', { paidAt: '2031-01-19T13:00:00Z' }, ['12.99', 'USD'], '12.99', 'US');
    const mine = await order('one', { paidAt: '2031-01-19T14:00:00Z' }, ['12.99', 'USD'], '12.99', 'US');
    const mail = async (code: string, isGift: boolean): Promise<void> => {
      await raw.query('INSERT INTO "BuyerMail" ("id", "email", "lang", "orderId", "gift") SELECT $1, $2, $3, "id", $4 FROM "WebOrder" WHERE "codeHash" = $5', [seen(`m${hex(16)}`), 'buyer@example.com', 'en', isGift, code]);
    };
    await mail(gift, true);
    await mail(mine, false);
    await aggregateDays(client, NOW, never);
    expect(await of('2031-01-18', 'orders')).toStrictEqual({ self: [1, null] });
    expect(await of('2031-01-19', 'orders')).toStrictEqual({ gift: [1, null], self: [2, null] });
  });

  it('reads a day live with the very rows the job writes for it (the panel’s today, step 94f4)', async () => {
    await seedDays();
    await aggregateDays(client, NOW, never);
    for (const day of ['2031-01-18', '2031-01-19']) {
      const live = await liveRows(client, new Date(cairoDayStart(day)), new Date(cairoDayStart(addDays(day, 1))));
      const stored = await rows(`WHERE "day" = '${day}' AND "metric" IN (${LIVE_METRICS.map((metric) => `'${metric}'`).join(', ')})`);
      const shape = (list: readonly { metric: string; key: string; count: number; sum: string | null }[]) => list.map((row) => `${row.metric} ${row.key} ${row.count} ${row.sum ?? '-'}`).sort();
      expect(shape(live)).toStrictEqual(shape(stored));
      expect(live.length).toBeGreaterThan(5);
    }
  });

  it('counts the telemetry of the day the server received it: installs, funnel, play, stall, crash, capability and guide matches', async () => {
    await seedDays();
    await aggregateDays(client, NOW, never);
    expect(await of('2031-01-19', 'telemetry.tvs')).toStrictEqual({ 'webos|1.1.0': [1, null], 'tizen|1.0.2': [1, null] });
    expect(await of('2031-01-19', 'funnel')).toStrictEqual({ install: [2, null] });
    expect(await of('2031-01-18', 'funnel')).toStrictEqual({ first_play: [1, null] });
    expect(await of('2031-01-19', 'play')).toStrictEqual({ 'live|avplay|ok': [2, null], 'vod|html5|network': [1, null] });
    expect(await of('2031-01-19', 'stall')).toStrictEqual({ recovered: [2, null], lost: [1, null] });
    // The two installs' paths make one signature; the stack with no frame is signed by its first line.
    const crashes = await of('2031-01-19', 'crash');
    expect(crashes[`1.1.0|main|${crashSignature(STACK('file:///a/b'))}`]).toStrictEqual([2, null]);
    expect(Object.keys(crashes)).toHaveLength(2);
    expect(Object.entries(crashes).filter(([key]) => /^1\.0\.2\|worker\|[0-9a-f]{12}$/.test(key))).toStrictEqual([[expect.any(String), [1, null]]]);
    expect(await of('2031-01-19', 'capability')).toStrictEqual({ 'mse=true': [2, null], 'hevc=false': [1, null], 'chromium=68': [1, null], 'chromium=56': [1, null] });
    expect(await of('2031-01-19', 'epg')).toStrictEqual({ '75-99': [1, null], '0': [1, null] });
  });

  it('marks every day it wrote as done with its row count, an empty day included', async () => {
    await seedDays();
    await aggregateDays(client, NOW, never);
    const done = Object.fromEntries((await rows(`WHERE "metric" = 'day.done'`)).map((row) => [row.day, row.count]));
    const counted = async (day: string): Promise<number> => (await rows(`WHERE "day" = '${day}' AND "metric" NOT IN ('day.done', 'tvs.active', 'tvs.blocked', 'households.frozen')`)).length;
    expect(Object.keys(done)).toStrictEqual(['2031-01-13', '2031-01-14', '2031-01-15', '2031-01-16', '2031-01-17', '2031-01-18', '2031-01-19']);
    expect(done['2031-01-19']).toBe(await counted('2031-01-19'));
    expect(done['2031-01-18']).toBe(await counted('2031-01-18'));
    expect(done['2031-01-15']).toBe(0);
  });

  it('takes the snapshots at the run, for the run’s own day only: active TVs (a check within 35 days), blocked TVs and frozen households', async () => {
    const before = async (): Promise<[number, number]> => [
      Number((await raw.query<{ n: string }>('SELECT count(*) AS n FROM "Trial" WHERE "blockedAt" IS NOT NULL AND "platform" = \'tizen\'')).rows[0]!.n),
      Number((await raw.query<{ n: string }>('SELECT count(*) AS n FROM "Household" WHERE "frozenAt" IS NOT NULL')).rows[0]!.n),
    ];
    const [blocked, frozen] = await before();
    await trial('webos', '2031-01-01T00:00:00Z', { lastCheckAt: new Date(NOW - 34 * DAY).toISOString(), version: '1.1.0' });
    await trial('webos', '2031-01-01T00:00:00Z', { lastCheckAt: new Date(NOW - 1000).toISOString(), version: '1.1.0' });
    await trial('webos', '2031-01-01T00:00:00Z', { lastCheckAt: new Date(NOW - 36 * DAY).toISOString(), version: '1.0.0' });
    await trial('tizen', '2031-01-01T00:00:00Z', { lastCheckAt: new Date(NOW - DAY).toISOString(), blocked: true });
    await household(true);
    await aggregateDays(client, NOW, never);
    expect(await of('2031-01-20', 'tvs.active')).toStrictEqual({ 'webos|1.1.0': [2, null], 'tizen|-': [1, null] });
    expect((await of('2031-01-20', 'tvs.blocked'))['tizen']).toStrictEqual([blocked + 1, null]);
    expect(await of('2031-01-20', 'households.frozen')).toStrictEqual({ '': [frozen + 1, null] });
    expect(await rows(`WHERE "metric" IN ('tvs.active', 'tvs.blocked', 'households.frozen') AND "day" <> '2031-01-20'`)).toStrictEqual([]);
    // A day later 01-20 is yesterday and written again: its snapshots, taken that day, stay.
    const taken = await rows(`WHERE "metric" IN ('tvs.active', 'tvs.blocked', 'households.frozen') AND "day" = '2031-01-20'`);
    await aggregateDays(client, NOW + DAY, never);
    expect(await rows(`WHERE "metric" IN ('tvs.active', 'tvs.blocked', 'households.frozen') AND "day" = '2031-01-20'`)).toStrictEqual(taken);
    expect((await rows(`WHERE "metric" = 'day.done' AND "day" = '2031-01-20'`)).length).toBe(1);
  });

  it('writes the same rows again on a second run, and a key whose rows went disappears from a fresh day', async () => {
    await seedDays();
    await aggregateDays(client, NOW, never);
    const first = await rows();
    await aggregateDays(client, NOW, never);
    expect(await rows()).toStrictEqual(first);
    await raw.query(`DELETE FROM "Trial" WHERE "firstSeen" = '2031-01-18T22:01:00Z'`);
    await aggregateDays(client, NOW, never);
    expect(await of('2031-01-19', 'trials')).toStrictEqual({ 'tizen|AE': [1, null] });
  });

  it('writes the same rows when two runs go at once (the cron may call twice): one waits for the other', async () => {
    await seedDays();
    await aggregateDays(client, NOW, never);
    const once = await rows();
    await raw.query('DELETE FROM "DailyStat"');
    const both = await Promise.all([aggregateDays(client, NOW, never), aggregateDays(client, NOW, never)]);
    expect(both).toStrictEqual([
      { days: STATS_BACK_DAYS, failed: 0, left: 0, snapshots: true },
      { days: STATS_BACK_DAYS, failed: 0, left: 0, snapshots: true },
    ]);
    expect(await rows()).toStrictEqual(once);
  });

  it('rewrites the last two days every run, but never a final day: an erase or a sweep later leaves its totals', async () => {
    await seedDays();
    await aggregateDays(client, NOW, never);
    // The buyer of 01-18's Home and the TVs are erased, and the telemetry swept.
    await raw.query(`DELETE FROM "TelemetryEvent" WHERE "receivedAt" >= '2030-12-01'`);
    await raw.query(`DELETE FROM "Licence" WHERE "createdAt" >= '2030-12-01'`);
    await raw.query(`DELETE FROM "Trial" WHERE "firstSeen" >= '2030-12-01'`);
    // A day later 01-19 is still fresh (rewritten), 01-18 is three days back and done (final).
    await aggregateDays(client, NOW + DAY, never);
    expect(await of('2031-01-19', 'trials')).toStrictEqual({});
    expect(await of('2031-01-19', 'telemetry.tvs')).toStrictEqual({});
    expect(await of('2031-01-18', 'trials')).toStrictEqual({ 'tizen|AE': [1, null] });
    expect(await of('2031-01-18', 'sales')).toStrictEqual({ 'web|one|SA|SAR': [1, '49.990'], 'web|home|SA|SAR': [1, '99.990'] });
    expect(await of('2031-01-18', 'funnel')).toStrictEqual({ first_play: [1, null] });
  });

  it('writes a day with no marker up to seven days back, never further', async () => {
    await trial('webos', '2031-01-12T10:00:00Z', { country: 'SA' });
    await trial('webos', '2031-01-13T10:00:00Z', { country: 'SA' });
    expect(statsDays(NOW, new Set(['2031-01-15', '2031-01-18']))).toStrictEqual(['2031-01-19', '2031-01-18', '2031-01-17', '2031-01-16', '2031-01-14', '2031-01-13']);
    await aggregateDays(client, NOW, never);
    expect(await of('2031-01-13', 'trials')).toStrictEqual({ 'webos|SA': [1, null] });
    expect(await rows(`WHERE "day" = '2031-01-12'`)).toStrictEqual([]);
    // A done day in the window is not written again: its totals stay as they were.
    await raw.query(`UPDATE "DailyStat" SET "count" = 7 WHERE "day" = '2031-01-13' AND "metric" = 'trials'`);
    await aggregateDays(client, NOW, never);
    expect(await of('2031-01-13', 'trials')).toStrictEqual({ 'webos|SA': [7, null] });
  });

  it('puts no TV, install, household, code, order, receipt or address in any key', async () => {
    await seedDays();
    await trial('webos', '2031-01-01T00:00:00Z', { lastCheckAt: new Date(NOW - DAY).toISOString(), version: '1.1.0' });
    await aggregateDays(client, NOW, never);
    const keys = (await rows()).map((row) => row.key);
    expect(keys.length).toBeGreaterThan(20);
    const found = keys.filter((key) => ids.some((id) => key.includes(id)) || /192\.0\.2\.|https?:|@/.test(key));
    expect(found).toStrictEqual([]);
  });

  it('keeps a metric’s 200 largest counts a day where a TV’s own words make the key', async () => {
    expect(STAT_KEYS_MAX).toBe(200);
    const name = (i: number): string => `p${String(i).padStart(3, '0')}`;
    const probes = (from: number, to: number): Record<string, boolean> => Object.fromEntries(Array.from({ length: to - from }, (_, i) => [name(from + i), true]));
    const at = '2031-01-19T10:00:00Z';
    await event('a', 'webos', '1.1.0', 'capability', { chromium: 68, probes: probes(0, 250) }, at);
    await event('b', 'webos', '1.1.0', 'capability', { chromium: 68, probes: probes(240, 250) }, at);
    for (let i = 0; i < 205; i++) {
      await event(`i${i}`, 'tizen', `2.0.${i}`, 'crash', { where: 'main', stack: 'Error: one' }, at);
      await trial('tizen', '2031-01-01T00:00:00Z', { lastCheckAt: new Date(NOW - DAY).toISOString(), version: `2.0.${i}` });
    }
    // The versions from 2.0.200 on twice, so they are among the largest.
    for (let i = 200; i < 205; i++) {
      await event(`j${i}`, 'tizen', `2.0.${i}`, 'crash', { where: 'main', stack: 'Error: one' }, at);
      await trial('tizen', '2031-01-01T00:00:00Z', { lastCheckAt: new Date(NOW - DAY).toISOString(), version: `2.0.${i}` });
    }
    await aggregateDays(client, NOW, never);
    const capability = await of('2031-01-19', 'capability');
    expect(Object.keys(capability)).toHaveLength(200);
    // Those of two TVs first, then by name.
    for (const key of ['chromium=68', `${name(240)}=true`, `${name(249)}=true`]) expect(capability[key], key).toStrictEqual([2, null]);
    expect([capability[`${name(0)}=true`], capability[`${name(188)}=true`], capability[`${name(189)}=true`], capability[`${name(239)}=true`]]).toStrictEqual([[1, null], [1, null], undefined, undefined]);
    const signature = crashSignature('Error: one');
    for (const [day, metric, keyOf] of [
      ['2031-01-19', 'telemetry.tvs', (i: number) => `tizen|2.0.${i}`],
      ['2031-01-19', 'crash', (i: number) => `2.0.${i}|main|${signature}`],
      ['2031-01-20', 'tvs.active', (i: number) => `tizen|2.0.${i}`],
    ] as const) {
      const kept = await of(day, metric);
      expect(Object.keys(kept), metric).toHaveLength(200);
      for (let i = 200; i < 205; i++) expect(kept[keyOf(i)], `${metric} ${i}`).toStrictEqual([2, null]);
    }
    // The day's marker counts the rows kept.
    expect((await of('2031-01-19', 'day.done'))['']![0]).toBe((await rows(`WHERE "day" = '2031-01-19' AND "metric" <> 'day.done'`)).length);
  });

  it('keeps a day’s sales when its telemetry fails, counts the day as failed, and writes it in a later run', async () => {
    await seedDays();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await aggregateDays(failingAt('2031-01-19', 'stall'), NOW, never)).toStrictEqual({ days: STATS_BACK_DAYS - 1, failed: 1, left: 0, snapshots: true });
    expect(errors.mock.calls).toStrictEqual([["daily: a day's telemetry totals failed (P2028)"]]);
    expect(await of('2031-01-19', 'trials')).toStrictEqual({ 'webos|SA': [1, null], 'tizen|AE': [1, null] });
    expect(Object.keys(await of('2031-01-19', 'sales')).length).toBeGreaterThan(2);
    // Nothing of its telemetry, and no marker; the other days are done.
    for (const metric of ['telemetry.tvs', 'funnel', 'stall', 'day.done']) expect(await of('2031-01-19', metric), metric).toStrictEqual({});
    expect(await of('2031-01-18', 'funnel')).toStrictEqual({ first_play: [1, null] });
    expect((await rows(`WHERE "metric" = 'day.done'`)).map((row) => row.day)).toStrictEqual(['2031-01-13', '2031-01-14', '2031-01-15', '2031-01-16', '2031-01-17', '2031-01-18']);
    // Four days on it is no fresh day any more: its missing marker brings it back.
    expect(await aggregateDays(client, NOW + 4 * DAY, never)).toMatchObject({ failed: 0, left: 0 });
    expect(await of('2031-01-19', 'stall')).toStrictEqual({ recovered: [2, null], lost: [1, null] });
    expect(Object.keys(await of('2031-01-19', 'day.done'))).toHaveLength(1);
  });

  it('stops between days once its deadline passes, and counts the days left for the next run', async () => {
    await seedDays();
    let calls = 0;
    expect(await aggregateDays(client, NOW, () => (calls += 1) > 2)).toStrictEqual({ days: 1, failed: 0, left: STATS_BACK_DAYS - 1, snapshots: true });
    expect((await rows(`WHERE "metric" = 'day.done'`)).map((row) => row.day)).toStrictEqual(['2031-01-19']);
    expect(await aggregateDays(client, NOW, () => true)).toStrictEqual({ days: 0, failed: 0, left: STATS_BACK_DAYS, snapshots: false });
  });
});

describe('a crash’s signature', () => {
  it('is the hash of the top three frames with each path cut to its file name', () => {
    expect(crashSignature(STACK('file:///one/place'))).toBe(crashSignature(STACK('http://192.0.2.1/other/dir')));
    expect(crashSignature(STACK('file:///one'))).toMatch(/^[0-9a-f]{12}$/);
    // The fourth frame doesn't count; the third does.
    expect(crashSignature(STACK('/a').replace('deep (/a/main.js:9:9)', 'other (/a/x.js:1:1)'))).toBe(crashSignature(STACK('/a')));
    expect(crashSignature(STACK('/a').replace('run (/a/vendor.js', 'run (/a/other.js'))).not.toBe(crashSignature(STACK('/a')));
    // No frame: the first line.
    expect(crashSignature('Error: one\nmore')).toBe(crashSignature('Error: one\nother'));
    expect(crashSignature('Error: one')).not.toBe(crashSignature('Error: two'));
  });
});

describe('JobRun(daily) (RELAY step 94f2)', () => {
  const noMail = (): never => {
    throw new Error('no mail setup here');
  };
  // Samsung: this file's Samsung licences have no TV, so the re-read (step 94f6c) never asks it.
  const noted = {
    services: () => Promise.resolve({ blobs: 'up', limiter: 'up' } as const),
    config: () => Promise.resolve(bundledConfig()),
    blobs: () => new MemoryBlobStore(),
    samsung: (): never => {
      throw new Error('no Samsung list here');
    },
  };

  it('records a run that ended well with its counts', async () => {
    let clock = NOW;
    const counts = await dailyJob({ db: () => client, mail: noMail, ...noted, now: () => (clock += 1000) }, 'https://lablo.example');
    const { rows: got } = await raw.query('SELECT "name", "startedAt", "finishedAt", "ok", "counts", "error" FROM "JobRun"');
    expect(got).toStrictEqual([{ name: DAILY_JOB, startedAt: new Date(NOW + 1000), finishedAt: new Date(clock), ok: true, counts: JSON.parse(JSON.stringify(counts)), error: null }]);
    expect(counts.stats).toStrictEqual({ days: STATS_BACK_DAYS, failed: 0, left: 0, snapshots: true });
  });

  it('starts no day’s totals once the run is past `statsMs`: the days are left for the next run', async () => {
    const counts = await dailyJob({ db: () => client, mail: noMail, ...noted, now: () => NOW }, 'https://lablo.example', { ...DAILY_LIMITS, statsMs: 0 });
    expect(counts.stats).toStrictEqual({ days: 0, failed: 0, left: STATS_BACK_DAYS, snapshots: false });
    expect(await rows()).toStrictEqual([]);
  });

  it('records a run that failed with its error’s kind, then throws the error as before', async () => {
    const services = (): Promise<never> => Promise.reject(Object.assign(new Error('the database went away'), { code: 'DB_GONE' }));
    await expect(dailyJob({ db: () => client, mail: noMail, ...noted, services, now: () => NOW }, 'https://lablo.example')).rejects.toThrow('the database went away');
    const { rows: got } = await raw.query('SELECT "ok", "error", "counts", "finishedAt" FROM "JobRun" WHERE "name" = $1', [DAILY_JOB]);
    expect(got).toStrictEqual([{ ok: false, error: 'DB_GONE', counts: null, finishedAt: new Date(NOW) }]);
  });

  it('a sweep that fails ends only itself: the next ones and the run go on (legal task 12)', async () => {
    let asked = 0;
    const db = (): PrismaClient => {
      asked += 1;
      if (asked > 1) throw Object.assign(new Error('the database went away'), { code: 'DB_GONE' });
      return client;
    };
    const errors: string[] = [];
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => void errors.push(args.map(String).join(' ')));
    const counts = await dailyJob({ db, mail: noMail, ...noted, now: () => NOW }, 'https://lablo.example');
    // The three sweeps that ask for the database themselves fail; those around them ran.
    expect([counts.subscribers, counts.telemetry, counts.telemetryTrimmed, counts.diag]).toStrictEqual([null, null, null, null]);
    expect([counts.unpaidOrders, counts.remoteCodes, counts.tvCountries]).toStrictEqual([0, 0, 0]);
    expect(errors.filter((line) => line.includes('sweep failed'))).toStrictEqual([
      'daily: the subscribers sweep failed (DB_GONE)',
      'daily: the telemetry sweep failed (DB_GONE)',
      'daily: the telemetry trim sweep failed (DB_GONE)',
      'daily: the reports sweep failed (DB_GONE)',
    ]);
    const { rows: got } = await raw.query('SELECT "ok", "error" FROM "JobRun" WHERE "name" = $1', [DAILY_JOB]);
    expect(got).toStrictEqual([{ ok: true, error: null }]);
  });

  it('shows a run in progress as neither ok nor failed, and a new run clears the last one’s end', async () => {
    await dailyJob({ db: () => client, mail: noMail, ...noted, now: () => NOW }, 'https://lablo.example');
    await raw.query(`UPDATE "JobRun" SET "state" = '{"kept": 1}'`);
    await jobStarted(client, DAILY_JOB, NOW + DAY);
    const { rows: got } = await raw.query('SELECT "startedAt", "finishedAt", "ok", "counts", "error", "state" FROM "JobRun"');
    expect(got).toStrictEqual([{ startedAt: new Date(NOW + DAY), finishedAt: null, ok: null, counts: null, error: null, state: { kept: 1 } }]);
    // The CHECK: an end and an outcome go together.
    await expect(raw.query(`UPDATE "JobRun" SET "ok" = true`)).rejects.toMatchObject({ code: '23514', constraint: 'JobRun_finished' });
  });
});
