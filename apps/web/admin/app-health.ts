/**
 * The admin panel's app health page (RELAY step 94f5; docs/design/admin-panel.md "### 8. App
 * health"), read as `lablo_admin`, totals only:
 *
 * - **Active TVs and version adoption, every TV:** a licence check within `ACTIVE_TV_DAYS`, read
 *   live with the daily job's own snapshot SQL (`activeTvsSql`), by platform and version.
 * - **The TVs that send reports** (they agreed to): from the daily totals, over a period of Cairo
 *   days (the sales page's picker). Counts of TVs (`telemetry.tvs`, `capability`: distinct installs
 *   a day) are the period's last day with totals: a sum over days would count a TV once a day.
 *   Events (the setup funnel, plays, stalls, crashes, guide matches) are summed over the period.
 *   Telemetry is never read live: a day's totals come with the next morning's run, so today has none.
 * - **Pairing outcomes are not recorded** (RELAY 94f review line 13): no telemetry event carries
 *   them, and a server-side count would include TVs whose owners turned reports off.
 */
import { FUNNEL_STEPS } from '@lablo/protocol';
import type { PrismaClient } from '../src/generated/prisma/client';
import { Prisma } from '../src/generated/prisma/client';
import { cairoDay } from '../src/server/cairo-day';
import { activeTvsSql } from '../src/server/daily-stats';
import type { SalesPeriod } from './sales';
import { daysOf } from './sales';

/** The crash signatures listed, most frequent first. */
export const CRASHES_SHOWN = 20;

/** The summed telemetry metrics. */
const EVENT_METRICS = ['funnel', 'play', 'stall', 'crash', 'epg'] as const;
/** The telemetry metrics that count TVs, read from one day. */
const TV_METRICS = ['telemetry.tvs', 'capability'] as const;

export interface VersionLine {
  readonly platform: string;
  readonly version: string;
  readonly tvs: number;
  /** Of the platform's TVs, 0 to 1. */
  readonly share: number;
}

export interface PlayLine {
  readonly mode: string;
  readonly engine: string;
  readonly plays: number;
  readonly failed: number;
}

export interface AppHealthFacts {
  readonly period: SalesPeriod;
  readonly today: string;
  /** The period's days before today with totals, and those without (today has none yet). */
  readonly days: { readonly stored: number; readonly missing: readonly string[] };
  readonly active: { readonly total: number; readonly versions: readonly VersionLine[] };
  /** The period's last day with totals, or null. */
  readonly lastDay: string | null;
  readonly reporting: { readonly total: number; readonly versions: readonly VersionLine[] };
  /** Each funnel step, in the funnel's order. */
  readonly funnel: readonly { readonly step: string; readonly count: number }[];
  readonly plays: readonly PlayLine[];
  readonly playErrors: readonly { readonly kind: string; readonly count: number }[];
  readonly stalls: { readonly recovered: number; readonly lost: number };
  readonly crashes: { readonly total: number; readonly top: readonly { readonly version: string; readonly where: string; readonly signature: string; readonly count: number }[] };
  readonly capabilities: readonly { readonly probe: string; readonly value: string; readonly tvs: number }[];
  readonly guide: readonly { readonly bucket: string; readonly count: number }[];
}

type Row = { readonly metric: string; readonly key: string; readonly count: number };

const byCountThenKey = <T extends { readonly count: number }>(key: (item: T) => string) => (a: T, b: T): number => b.count - a.count || (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);

/** `platform|version` rows as versions with their share of their platform, most TVs first. */
export function versionLines(rows: readonly { readonly key: string; readonly count: number }[]): { total: number; versions: VersionLine[] } {
  const perPlatform = new Map<string, number>();
  const lines = rows.map((row) => {
    const [platform = '-', version = '-'] = row.key.split('|');
    perPlatform.set(platform, (perPlatform.get(platform) ?? 0) + row.count);
    return { platform, version, tvs: row.count };
  });
  const versions = lines
    .map((line) => ({ ...line, share: line.tvs / (perPlatform.get(line.platform) ?? line.tvs) }))
    .sort((a, b) => (a.platform < b.platform ? -1 : a.platform > b.platform ? 1 : b.tvs - a.tvs || (a.version < b.version ? -1 : a.version > b.version ? 1 : 0)));
  return { total: lines.reduce((sum, line) => sum + line.tvs, 0), versions };
}

/** The facts from the period's summed event rows and its last day's TV rows (pure). */
export function healthFromRows(events: readonly Row[], lastDay: readonly Row[]): Pick<AppHealthFacts, 'reporting' | 'funnel' | 'plays' | 'playErrors' | 'stalls' | 'crashes' | 'capabilities' | 'guide'> {
  const of = (rows: readonly Row[], metric: string): Row[] => rows.filter((row) => row.metric === metric);
  const funnelCounts = new Map(of(events, 'funnel').map((row) => [row.key, row.count]));
  const plays = new Map<string, PlayLine>();
  const errors = new Map<string, number>();
  for (const row of of(events, 'play')) {
    const [mode = '-', engine = '-', kind = '-'] = row.key.split('|');
    const line = plays.get(`${mode}|${engine}`) ?? { mode, engine, plays: 0, failed: 0 };
    const failed = kind !== 'ok';
    plays.set(`${mode}|${engine}`, { ...line, plays: line.plays + row.count, failed: line.failed + (failed ? row.count : 0) });
    if (failed) errors.set(kind, (errors.get(kind) ?? 0) + row.count);
  }
  const stall = new Map(of(events, 'stall').map((row) => [row.key, row.count]));
  const crashRows = of(events, 'crash').map((row) => {
    const [version = '-', where = '-', signature = '-'] = row.key.split('|');
    return { version, where, signature, count: row.count };
  });
  return {
    reporting: versionLines(of(lastDay, 'telemetry.tvs')),
    funnel: FUNNEL_STEPS.map((step) => ({ step, count: funnelCounts.get(step) ?? 0 })),
    plays: [...plays.values()].sort((a, b) => b.plays - a.plays || (`${a.mode}|${a.engine}` < `${b.mode}|${b.engine}` ? -1 : 1)),
    playErrors: [...errors].map(([kind, count]) => ({ kind, count })).sort(byCountThenKey((item) => item.kind)),
    stalls: { recovered: stall.get('recovered') ?? 0, lost: stall.get('lost') ?? 0 },
    crashes: {
      total: crashRows.reduce((sum, row) => sum + row.count, 0),
      top: crashRows.sort(byCountThenKey((row) => `${row.signature}|${row.version}|${row.where}`)).slice(0, CRASHES_SHOWN),
    },
    capabilities: of(lastDay, 'capability')
      .map((row) => {
        const cut = row.key.indexOf('=');
        return { probe: cut < 0 ? row.key : row.key.slice(0, cut), value: cut < 0 ? '' : row.key.slice(cut + 1), tvs: row.count };
      })
      .sort((a, b) => (a.probe < b.probe ? -1 : a.probe > b.probe ? 1 : b.tvs - a.tvs || (a.value < b.value ? -1 : a.value > b.value ? 1 : 0))),
    guide: of(events, 'epg')
      .map((row) => ({ bucket: row.key, count: row.count }))
      .sort((a, b) => (a.bucket < b.bucket ? -1 : a.bucket > b.bucket ? 1 : 0)),
  };
}

/** The app health of `period` at `now`. */
export async function appHealthFacts(client: PrismaClient, period: SalesPeriod, now: number): Promise<AppHealthFacts> {
  const today = cairoDay(now);
  const before = daysOf(period.from, period.to).filter((day) => day < today);
  const done = (
    await client.$queryRaw<{ day: string }[]>`
      SELECT to_char("day", 'YYYY-MM-DD') AS day FROM "DailyStat" WHERE "metric" = 'day.done' AND "day" >= ${period.from}::date AND "day" <= ${period.to}::date AND "day" < ${today}::date ORDER BY 1`
  ).map((row) => row.day);
  const doneSet = new Set(done);
  const lastDay = done.at(-1) ?? null;
  const events =
    done.length === 0
      ? []
      : await client.$queryRaw<Row[]>`
          SELECT "metric", "key", sum("count")::int AS count FROM "DailyStat"
          WHERE "day" IN (${Prisma.join(done.map((day) => Prisma.sql`${day}::date`))}) AND "metric" IN (${Prisma.join([...EVENT_METRICS])}) GROUP BY 1, 2`;
  const last =
    lastDay === null
      ? []
      : await client.$queryRaw<Row[]>`SELECT "metric", "key", "count" FROM "DailyStat" WHERE "day" = ${lastDay}::date AND "metric" IN (${Prisma.join([...TV_METRICS])})`;
  const active = await client.$queryRaw<{ key: string; count: number }[]>`SELECT q.key, q.count FROM (${activeTvsSql(now)}) AS q`;
  return {
    period,
    today,
    days: { stored: done.length, missing: before.filter((day) => !doneSet.has(day)) },
    active: versionLines(active),
    lastDay,
    ...healthFromRows(events, last),
  };
}
