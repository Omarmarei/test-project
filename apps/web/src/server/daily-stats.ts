/**
 * The admin panel's daily totals (RELAY step 94f2; docs/design/admin-panel.md "## New data"), which
 * the daily job writes (`aggregateDays`, after its deletions) into `DailyStat`: per Cairo day
 * (`cairo-day.ts`), per metric, a key and a count (and a sum for money). A key names a platform, an
 * app version, a country, a currency, a product, a channel or an outcome, never a TV, an install, a
 * household, a person, a code, an address or a host, so the totals outlive the rows they count (the
 * privacy text says so: telemetry goes after 90 days, an erase takes a buyer's rows).
 *
 * **What a day holds** (each metric one GROUP BY over UTC instants from `cairoDayStart`; the source
 * columns are `timestamp(3)` holding UTC, review line 3):
 * - `trials`: the TVs first seen that day, by platform and latest country (`Trial.firstSeen`).
 * - `sales` and `sales.usd`, `refunds` and `refunds.usd` (review line 5: one count per sale): a
 *   website order at its `paidAt` (never again as the voucher licence its code makes), a Samsung or
 *   Paymentwall licence at its `createdAt`; batch vouchers and the fake store never. A refund on its
 *   own day, once per sale: an order's at its `refundedAt`, else at the first refund of a licence its
 *   code gave (the desk refunds the licence only). By channel (`web`: orders and the phone's QR;
 *   `lg`: LG's form; `samsung`), product, country and, for the amounts, currency.
 * - `orders`: the website orders paid that day, `gift` or `self` (the buyer's mail says which; step
 *   94f4), as the mails go when an order is erased.
 * - The telemetry of the TVs that send it, by `receivedAt`'s day: `telemetry.tvs` (installs by
 *   platform and version), `funnel` by step, `play` by mode, engine and outcome, `stall` (recovered
 *   or lost), `crash` by version, `where` and `crashSignature`, `capability` (installs by probe and
 *   value, and by Chromium version), `epg` by match-rate bucket.
 * - `day.done`: written last, with the count of the day's other rows, so an empty day is not missing.
 *
 * **Snapshots**, taken at the run for the run's own day only (a past day's can't be read again):
 * `tvs.active` (a check within `ACTIVE_TV_DAYS`, by platform and version), `tvs.blocked` (by
 * platform), `households.frozen`. A second run that day replaces them.
 *
 * **Which days a run writes** (review line 6): the last `STATS_FRESH_DAYS` complete days every run
 * (late pingbacks and refunds, and an erase inside them can lower a day's totals), and any day up to
 * `STATS_BACK_DAYS` back that has no `day.done`. An older day, or one in that window with its marker,
 * is final: an erase or a sweep never rewrites it. Each day in two transactions, its sales then its
 * telemetry with the marker, each deleting its rows and writing them again (a key that disappeared
 * goes): telemetry that can't be counted never takes the sales, the other days or the job's pushes
 * with it (step 98d2). It is logged and counted as `failed`, and the day's missing marker brings it
 * back in the next runs. Between days the run checks `stop`, and the days it didn't reach are
 * counted as left (the next run writes them).
 *
 * **The rows stay for good, so a day has a bound of them:** of the keys a TV's own words make (a
 * version, a probe's name, a crash) it keeps the `STAT_KEYS_MAX` counted most (`writeKeys`).
 */
import { createHash } from 'node:crypto';
import type { PrismaClient } from '../generated/prisma/client';
import { Prisma } from '../generated/prisma/client';
import { addDays, cairoDay, cairoDayStart } from './cairo-day';
import { errorKind } from './health';

/** The metrics `DailyStat` may hold (CHECK `DailyStat_metric` lists the same). */
export const DAILY_METRICS = [
  'day.done',
  'trials',
  'tvs.active',
  'tvs.blocked',
  'households.frozen',
  'sales',
  'sales.usd',
  'refunds',
  'refunds.usd',
  'orders',
  'telemetry.tvs',
  'funnel',
  'play',
  'stall',
  'crash',
  'capability',
  'epg',
] as const;
export type DailyMetric = (typeof DAILY_METRICS)[number];

/** The metrics taken at the run time, for the run's own day only. */
export const SNAPSHOT_METRICS = ['tvs.active', 'tvs.blocked', 'households.frozen'] as const satisfies readonly DailyMetric[];

/** The keys one metric of one day keeps, the highest counts first, where a TV's own words make the key. */
export const STAT_KEYS_MAX = 200;

/** The complete days every run writes again: yesterday and the day before. */
export const STATS_FRESH_DAYS = 2;

/** How far back a run writes a day that has no `day.done`. */
export const STATS_BACK_DAYS = 7;

/** A TV is active while its latest licence check is this recent: one that needs no licence checks once in 30 days (`LICENCE_QUIET_DAYS`). */
export const ACTIVE_TV_DAYS = 35;

/** The crashes of one day read for their signatures, at most. */
export const CRASHES_READ = 5000;

/** What `aggregateDays` did: the days written, those whose telemetry failed, those left for the next run, whether the snapshots were taken (a type, so `JobRun.counts` takes it as JSON). */
export type StatsCounts = {
  readonly days: number;
  readonly failed: number;
  readonly left: number;
  readonly snapshots: boolean;
};

/**
 * The advisory lock every totals transaction takes first: two runs at once (Vercel may deliver the
 * cron twice) write one after the other, the second replacing the first's rows, never colliding on
 * a key the first has not committed yet.
 */
export const STATS_LOCK = 94_002;

type Tx = Prisma.TransactionClient;

/** Takes `STATS_LOCK` until the transaction ends. */
async function lockStats(tx: Tx): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${STATS_LOCK}::bigint)`;
}

/** The days a run at `now` writes, newest first, given the days in the window that are done. */
export function statsDays(now: number, done: ReadonlySet<string>): string[] {
  const today = cairoDay(now);
  const days: string[] = [];
  for (let back = 1; back <= STATS_BACK_DAYS; back += 1) {
    const day = addDays(today, -back);
    if (back <= STATS_FRESH_DAYS || !done.has(day)) days.push(day);
  }
  return days;
}

/**
 * A crash's signature: a short hash of its stack's top three frames with each path cut to its file
 * name (the same crash in the same build, wherever the app's files sit), else of its first line.
 */
export function crashSignature(stack: string): string {
  const lines = stack.split('\n').map((line) => line.trim());
  const frames = lines.filter((line) => line.startsWith('at ')).slice(0, 3);
  const text = (frames.length > 0 ? frames : lines.slice(0, 1)).map((line) => line.replace(/[^\s()]*[/\\]/g, '')).join('\n');
  return createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 12);
}

/**
 * The active TVs at `now` (a licence check within `ACTIVE_TV_DAYS`), by `platform|version`: one
 * SELECT of `key` and `count`, the job's `tvs.active` snapshot and the admin panel's app health
 * (RELAY step 94f5) alike.
 */
export function activeTvsSql(now: number): Prisma.Sql {
  const since = new Date(now - ACTIVE_TV_DAYS * 86_400_000);
  return Prisma.sql`
    SELECT "platform" || '|' || coalesce("lastAppVersion", '-') AS key, count(*)::int AS count
    FROM "Trial" WHERE "lastCheckAt" >= ${since}::timestamp(3) GROUP BY 1`;
}

/** Writes one metric of `day` from `select` (its `key` and `count`): the `STAT_KEYS_MAX` keys counted most. */
function writeKeys(tx: Tx, day: string, metric: DailyMetric, select: Prisma.Sql): Promise<number> {
  return tx.$executeRaw`
    INSERT INTO "DailyStat" ("day", "metric", "key", "count")
    SELECT ${day}::date, ${metric}::text, q.key, q.count FROM (${select}) AS q ORDER BY q.count DESC, q.key LIMIT ${STAT_KEYS_MAX}::int`;
}

/** The run's snapshots for `today`, replacing any taken earlier that day. */
async function writeSnapshots(tx: Tx, today: string, now: number): Promise<void> {
  await lockStats(tx);
  await tx.$executeRaw`DELETE FROM "DailyStat" WHERE "day" = ${today}::date AND "metric" IN ('tvs.active', 'tvs.blocked', 'households.frozen')`;
  await writeKeys(tx, today, 'tvs.active', activeTvsSql(now));
  await tx.$executeRaw`
    INSERT INTO "DailyStat" ("day", "metric", "key", "count")
    SELECT ${today}::date, 'tvs.blocked', "platform" AS key, count(*)::int FROM "Trial" WHERE "blockedAt" IS NOT NULL GROUP BY 3`;
  await tx.$executeRaw`
    INSERT INTO "DailyStat" ("day", "metric", "key", "count")
    SELECT ${today}::date, 'households.frozen', '' AS key, count(*)::int FROM "Household" WHERE "frozenAt" IS NOT NULL HAVING count(*) > 0`;
}

/**
 * The metrics the admin panel also reads live for a day the job hasn't written (today, or a recent
 * day before its run, RELAY step 94f4): each one SELECT of `key`, `count` and `sum` over the instants
 * `from` to `to`, the same text the daily job writes with, so the live and the stored totals can't
 * drift apart. A Paymentwall licence with no channel is LG's (the pingback writes one from step 94f2).
 */
export const LIVE_METRICS = ['trials', 'sales', 'sales.usd', 'refunds', 'refunds.usd', 'orders'] as const satisfies readonly DailyMetric[];
export type LiveMetric = (typeof LIVE_METRICS)[number];

const SALE_CHANNEL = Prisma.sql`(CASE WHEN "store" = 'samsung' THEN 'samsung' ELSE coalesce("channel", 'lg') END)`;
/** A web order's refund instant: its own, else the first refund of a licence its code gave (the desk refunds the licence only). */
const ORDER_REFUNDED = Prisma.sql`coalesce(o."refundedAt", (SELECT min(l."refundedAt") FROM "Licence" AS l WHERE l."voucherHash" = o."codeHash"))`;

function salesSql(from: Date, to: Date, usd: boolean): Prisma.Sql {
  const store = usd ? Prisma.sql`'|' || coalesce("country", '-') AS key, "usd"::numeric AS value` : Prisma.sql`'|' || coalesce("country", '-') || '|' || coalesce("currency", '-') AS key, "amount"::numeric AS value`;
  return Prisma.sql`
    SELECT s.key, count(*)::int AS count, sum(s.value) AS sum FROM (
      SELECT ${SALE_CHANNEL} || '|' || "kind" || ${store}
      FROM "Licence" WHERE "store" IN ('samsung', 'paymentwall') AND "createdAt" >= ${from}::timestamp(3) AND "createdAt" < ${to}::timestamp(3)
      UNION ALL
      SELECT 'web|' || "kind" || ${store}
      FROM "WebOrder" WHERE "paidAt" >= ${from}::timestamp(3) AND "paidAt" < ${to}::timestamp(3)
    ) AS s GROUP BY s.key`;
}

function refundsSql(from: Date, to: Date, usd: boolean): Prisma.Sql {
  const licence = usd ? Prisma.sql`'|' || coalesce("country", '-') AS key, "usd"::numeric AS value` : Prisma.sql`'|' || coalesce("country", '-') || '|' || coalesce("currency", '-') AS key, "amount"::numeric AS value`;
  const order = usd ? Prisma.sql`'|' || coalesce(o."country", '-') AS key, o."usd"::numeric AS value` : Prisma.sql`'|' || coalesce(o."country", '-') || '|' || coalesce(o."currency", '-') AS key, o."amount"::numeric AS value`;
  return Prisma.sql`
    SELECT s.key, count(*)::int AS count, sum(s.value) AS sum FROM (
      SELECT ${SALE_CHANNEL} || '|' || "kind" || ${licence}
      FROM "Licence" WHERE "store" IN ('samsung', 'paymentwall') AND "refundedAt" >= ${from}::timestamp(3) AND "refundedAt" < ${to}::timestamp(3)
      UNION ALL
      SELECT 'web|' || o."kind" || ${order}
      FROM "WebOrder" AS o
      WHERE o."paidAt" IS NOT NULL AND ${ORDER_REFUNDED} >= ${from}::timestamp(3) AND ${ORDER_REFUNDED} < ${to}::timestamp(3)
    ) AS s GROUP BY s.key`;
}

/** Each live metric's SELECT for the instants `from` to `to`. */
export function liveMetricSql(metric: LiveMetric, from: Date, to: Date): Prisma.Sql {
  switch (metric) {
    case 'trials':
      return Prisma.sql`
        SELECT "platform" || '|' || coalesce("country", '-') AS key, count(*)::int AS count, NULL::numeric AS sum
        FROM "Trial" WHERE "firstSeen" >= ${from}::timestamp(3) AND "firstSeen" < ${to}::timestamp(3) GROUP BY 1`;
    case 'sales':
      return salesSql(from, to, false);
    case 'sales.usd':
      return salesSql(from, to, true);
    case 'refunds':
      return refundsSql(from, to, false);
    case 'refunds.usd':
      return refundsSql(from, to, true);
    case 'orders':
      // Website orders paid that day, gifts apart (the buyer's mail says so; an order with no mail is the buyer's own).
      return Prisma.sql`
        SELECT (CASE WHEN m."gift" THEN 'gift' ELSE 'self' END) AS key, count(*)::int AS count, NULL::numeric AS sum
        FROM "WebOrder" AS o LEFT JOIN "BuyerMail" AS m ON m."orderId" = o."id"
        WHERE o."paidAt" >= ${from}::timestamp(3) AND o."paidAt" < ${to}::timestamp(3) GROUP BY 1`;
  }
}

/** A live metric's row: what `liveMetricSql` answers. */
export interface StatRow {
  readonly metric: string;
  readonly key: string;
  readonly count: number;
  /** The sum as text (numeric), or null. */
  readonly sum: string | null;
}

/** The live metrics of the instants `from` to `to`, read now (the panel's today), the sums in `DailyStat.sum`'s own scale. */
export async function liveRows(client: Pick<PrismaClient, '$queryRaw'>, from: Date, to: Date): Promise<StatRow[]> {
  const rows: StatRow[] = [];
  for (const metric of LIVE_METRICS) {
    const got = await client.$queryRaw<{ key: string; count: number; sum: string | null }[]>`SELECT q.key, q.count, q.sum::numeric(16, 3)::text AS sum FROM (${liveMetricSql(metric, from, to)}) AS q`;
    for (const row of got) rows.push({ metric, key: row.key, count: row.count, sum: row.sum });
  }
  return rows;
}

/** The trials and the sales of `day` (its instants `from` to `to`), written again; answers the rows written. */
async function writeSales(tx: Tx, day: string, from: Date, to: Date): Promise<number> {
  await lockStats(tx);
  await tx.$executeRaw`DELETE FROM "DailyStat" WHERE "day" = ${day}::date AND "metric" IN (${Prisma.join([...LIVE_METRICS])})`;
  let rows = 0;
  for (const metric of LIVE_METRICS) {
    rows += await tx.$executeRaw`
      INSERT INTO "DailyStat" ("day", "metric", "key", "count", "sum")
      SELECT ${day}::date, ${metric}::text, q.key, q.count, q.sum FROM (${liveMetricSql(metric, from, to)}) AS q`;
  }
  return rows;
}

/**
 * The telemetry of `day`, by the instant the server received it, written again, then the day's
 * marker with the count of its rows (`sales` of them from `writeSales`). A TV's number lasts 30 days:
 * on the day it changes, a TV that sent under both counts twice in `telemetry.tvs`, and each number
 * sends its `capability` once, so those keys count a TV again every 30 days.
 */
async function writeTelemetry(tx: Tx, day: string, from: Date, to: Date, sales: number): Promise<void> {
  await lockStats(tx);
  await tx.$executeRaw`DELETE FROM "DailyStat" WHERE "day" = ${day}::date AND "metric" NOT IN (${Prisma.join([...LIVE_METRICS, ...SNAPSHOT_METRICS])})`;
  const received = Prisma.sql`"receivedAt" >= ${from}::timestamp(3) AND "receivedAt" < ${to}::timestamp(3)`;
  let rows = sales;
  rows += await writeKeys(tx, day, 'telemetry.tvs', Prisma.sql`
    SELECT "platform" || '|' || "appVersion" AS key, count(DISTINCT "installId")::int AS count FROM "TelemetryEvent" WHERE ${received} GROUP BY 1`);
  rows += await writeKeys(tx, day, 'funnel', Prisma.sql`
    SELECT coalesce("data"->>'step', '-') AS key, count(*)::int AS count FROM "TelemetryEvent" WHERE "kind" = 'funnel' AND ${received} GROUP BY 1`);
  rows += await writeKeys(tx, day, 'play', Prisma.sql`
    SELECT coalesce("data"->>'mode', '-') || '|' || coalesce("data"->>'engine', '-') || '|' || coalesce("data"->'error'->>'kind', 'ok') AS key, count(*)::int AS count
    FROM "TelemetryEvent" WHERE "kind" = 'play_result' AND ${received} GROUP BY 1`);
  rows += await writeKeys(tx, day, 'stall', Prisma.sql`
    SELECT (CASE WHEN "data"->>'recovered' = 'true' THEN 'recovered' ELSE 'lost' END) AS key, count(*)::int AS count
    FROM "TelemetryEvent" WHERE "kind" = 'stall' AND ${received} GROUP BY 1`);
  rows += await writeKeys(tx, day, 'capability', Prisma.sql`
    SELECT c.key, count(DISTINCT c."installId")::int AS count FROM (
      SELECT p.key || '=' || (p.value #>> '{}') AS key, e."installId"
      FROM "TelemetryEvent" AS e CROSS JOIN LATERAL jsonb_each(CASE WHEN jsonb_typeof(e."data"->'probes') = 'object' THEN e."data"->'probes' ELSE '{}'::jsonb END) AS p
      WHERE e."kind" = 'capability' AND ${received}
      UNION ALL
      SELECT 'chromium=' || coalesce(e."data"->>'chromium', '-') AS key, e."installId"
      FROM "TelemetryEvent" AS e WHERE e."kind" = 'capability' AND ${received}
    ) AS c WHERE char_length(c.key) <= 120 GROUP BY c.key`);
  rows += await writeKeys(tx, day, 'epg', Prisma.sql`
    SELECT coalesce("data"->>'rate', '-') AS key, count(*)::int AS count FROM "TelemetryEvent" WHERE "kind" = 'epg_match' AND ${received} GROUP BY 1`);
  rows += await writeCrashes(tx, day, from, to);
  await tx.$executeRaw`INSERT INTO "DailyStat" ("day", "metric", "key", "count") VALUES (${day}::date, 'day.done', '', ${rows})`;
}

/** The day's crashes by version, `where` and signature (the signature is made here, not in SQL). */
async function writeCrashes(tx: Tx, day: string, from: Date, to: Date): Promise<number> {
  const crashes = await tx.$queryRaw<{ version: string; place: string | null; stack: string | null }[]>`
    SELECT "appVersion" AS version, "data"->>'where' AS place, "data"->>'stack' AS stack
    FROM "TelemetryEvent" WHERE "kind" = 'crash' AND "receivedAt" >= ${from}::timestamp(3) AND "receivedAt" < ${to}::timestamp(3)
    ORDER BY "id" LIMIT ${CRASHES_READ}`;
  const counts = new Map<string, number>();
  for (const crash of crashes) {
    const key = `${crash.version}|${crash.place ?? '-'}|${crashSignature(crash.stack ?? '')}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  if (counts.size === 0) return 0;
  const date = new Date(`${day}T00:00:00.000Z`);
  const most = [...counts].sort(([a, n], [b, m]) => m - n || (a < b ? -1 : 1)).slice(0, STAT_KEYS_MAX);
  const done = await tx.dailyStat.createMany({ data: most.map(([key, count]) => ({ day: date, metric: 'crash', key, count })) });
  return done.count;
}

/**
 * Writes the totals a run at `now` owes (the module's comment): the snapshots for today, then the
 * days newest first, each in its own transactions, until `stop()` says the run has no time left.
 */
export async function aggregateDays(client: PrismaClient, now: number, stop: () => boolean): Promise<StatsCounts> {
  const today = cairoDay(now);
  const oldest = addDays(today, -STATS_BACK_DAYS);
  const marked = await client.$queryRaw<{ day: string }[]>`
    SELECT to_char("day", 'YYYY-MM-DD') AS day FROM "DailyStat" WHERE "metric" = 'day.done' AND "day" >= ${oldest}::date AND "day" < ${today}::date`;
  const days = statsDays(now, new Set(marked.map((row) => row.day)));
  if (stop()) return { days: 0, failed: 0, left: days.length, snapshots: false };
  await client.$transaction((tx) => writeSnapshots(tx, today, now));
  let written = 0;
  let failed = 0;
  for (const day of days) {
    if (stop()) break;
    const from = new Date(cairoDayStart(day));
    const to = new Date(cairoDayStart(addDays(day, 1)));
    const sales = await client.$transaction((tx) => writeSales(tx, day, from, to), { timeout: 20_000 });
    try {
      await client.$transaction((tx) => writeTelemetry(tx, day, from, to, sales), { timeout: 20_000 });
      written += 1;
    } catch (error) {
      console.error(`daily: a day's telemetry totals failed (${errorKind(error)})`);
      failed += 1;
    }
  }
  return { days: written, failed, left: days.length - written - failed, snapshots: true };
}
