/**
 * The admin panel's release tracker (RELAY step 94h2; docs/design/admin-panel.md "### 12. More"),
 * read as `lablo_admin`, totals only:
 *
 * - **Adoption:** the active TVs now (a licence check within `ACTIVE_TV_DAYS`), by platform and
 *   version, with app health's own SQL (`activeTvsSql`).
 * - **Crash rate:** over the last `CRASH_RATE_DAYS` Cairo days before today that have totals, a
 *   version's crashes (`crash`, keyed `version|where|signature`) per 100 TV-days that sent reports
 *   (`telemetry.tvs`, keyed `platform|version`, summed over those days: one TV reporting on 3 days
 *   is 3 TV-days). A crash's key has no platform, so the rate is per version, both platforms
 *   together. Only TVs whose owners agreed to send reports are in it.
 *
 * The store submissions are the panel's own (its database's `StoreSubmission`), so they are not here.
 */
import { compareVersions } from '@lablo/protocol';
import type { PrismaClient } from '../src/generated/prisma/client';
import { Prisma } from '../src/generated/prisma/client';
import { addDays, cairoDay } from '../src/server/cairo-day';
import { activeTvsSql } from '../src/server/daily-stats';
import type { VersionLine } from './app-health';
import { versionLines } from './app-health';

/** The days a crash rate covers: the last ones before today. */
export const CRASH_RATE_DAYS = 7;

export interface VersionCrashes {
  readonly version: string;
  readonly crashes: number;
  /** The reporting TVs summed over the days. */
  readonly tvDays: number;
  /** Crashes per 100 TV-days, or null with no TV-day. */
  readonly perHundred: number | null;
}

export interface ReleaseFacts {
  readonly today: string;
  /** The window's first and last day, and how many of its days have totals. */
  readonly window: { readonly from: string; readonly to: string; readonly stored: number };
  readonly active: { readonly total: number; readonly versions: readonly VersionLine[] };
  /** Newest version first. */
  readonly crashes: readonly VersionCrashes[];
}

type KeyCount = { readonly key: string; readonly count: number };

/** Newest first; a version that isn't one (a TV that never told its version: "-") last. */
export function byVersionDesc(a: string, b: string): number {
  const order = compareVersions(b, a);
  if (!Number.isNaN(order)) return order;
  const aBad = Number.isNaN(compareVersions(a, a));
  const bBad = Number.isNaN(compareVersions(b, b));
  if (aBad !== bBad) return aBad ? 1 : -1;
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Each version's crashes and TV-days from the window's summed `crash` and `telemetry.tvs` rows (pure). */
export function versionCrashes(crashRows: readonly KeyCount[], tvRows: readonly KeyCount[]): VersionCrashes[] {
  const lines = new Map<string, { crashes: number; tvDays: number }>();
  const lineOf = (version: string) => {
    let line = lines.get(version);
    if (line === undefined) lines.set(version, (line = { crashes: 0, tvDays: 0 }));
    return line;
  };
  for (const row of crashRows) lineOf(row.key.split('|')[0] ?? '-').crashes += row.count;
  for (const row of tvRows) lineOf(row.key.split('|')[1] ?? '-').tvDays += row.count;
  return [...lines]
    .map(([version, line]) => ({ version, ...line, perHundred: line.tvDays === 0 ? null : (line.crashes * 100) / line.tvDays }))
    .sort((a, b) => byVersionDesc(a.version, b.version));
}

/** The release tracker's facts at `now`. */
export async function releaseFacts(client: PrismaClient, now: number): Promise<ReleaseFacts> {
  const today = cairoDay(now);
  const from = addDays(today, -CRASH_RATE_DAYS);
  const to = addDays(today, -1);
  const done = (
    await client.$queryRaw<{ day: string }[]>`
      SELECT to_char("day", 'YYYY-MM-DD') AS day FROM "DailyStat" WHERE "metric" = 'day.done' AND "day" >= ${from}::date AND "day" <= ${to}::date ORDER BY 1`
  ).map((row) => row.day);
  const sums =
    done.length === 0
      ? []
      : await client.$queryRaw<(KeyCount & { readonly metric: string })[]>`
          SELECT "metric", "key", sum("count")::int AS count FROM "DailyStat"
          WHERE "day" IN (${Prisma.join(done.map((day) => Prisma.sql`${day}::date`))}) AND "metric" IN ('crash', 'telemetry.tvs') GROUP BY 1, 2`;
  const active = await client.$queryRaw<KeyCount[]>`SELECT q.key, q.count FROM (${activeTvsSql(now)}) AS q`;
  return {
    today,
    window: { from, to, stored: done.length },
    active: versionLines(active),
    crashes: versionCrashes(
      sums.filter((row) => row.metric === 'crash'),
      sums.filter((row) => row.metric === 'telemetry.tvs'),
    ),
  };
}
