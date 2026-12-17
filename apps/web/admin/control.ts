/**
 * The control room (RELAY step 94g; admin-panel.md §9): what the panel's `/control` page reads and
 * checks. 94g1 gives it the live config as the panel sees it and the upload's check (`checkUpload`
 * in src/server/live-config.ts: the production keys only, newer than the live config and the
 * bundled file). 94g2 adds the drafts and the impact preview, 94g3 the release history a rollback
 * drafts from (each release checked as the live config checks it), 94g4 the takedowns.
 */
import type { RuleMatch } from '@lablo/protocol';
import { compareVersions, matchesRule } from '@lablo/protocol';
import type { PrismaClient } from '../src/generated/prisma/client';
import { ACTIVE_TV_DAYS } from '../src/server/daily-stats';
import type { LiveConfig } from '../src/server/live-config';
import { bundledConfig, checkRelease, LIVE_CONFIG_ROWS, pickConfig, releaseKeys } from '../src/server/live-config';

export type { LiveConfig, LiveConfigSource, UploadCheck, UploadRefusal, UploadRelease } from '../src/server/live-config';
export { bundledConfig, checkUpload, UPLOAD_AHEAD_MS, UPLOAD_MAX_CHARS, uploadKeys } from '../src/server/live-config';

const RELEASE_COLUMNS = { id: true, doc: true, sig: true, issuedAt: true, expiresAt: true } as const;

/**
 * The live config as the panel sees it, read with `client`: the newest release that passes
 * `liveConfig()`'s checks, else the bundled file. The token-keys check is left out (the panel has
 * no licence key: `checkUpload` checks an upload's token keys against the bundled file instead).
 */
export async function panelLiveConfig(client: PrismaClient, production: boolean): Promise<LiveConfig> {
  const rows = await client.configRelease.findMany({ orderBy: { issuedAt: 'desc' }, take: LIVE_CONFIG_ROWS, select: RELEASE_COLUMNS });
  return pickConfig(rows, { production, licenceKey: () => null, log: () => undefined });
}

/** How many of the newest releases the control room lists to draft from (step 94g3's rollback). */
export const RELEASE_HISTORY_ROWS = 20;

/** The releases a rollback may start from: the newest `RELEASE_HISTORY_ROWS`, and how many of them fail the live config's checks. */
export interface ReleaseHistory {
  /** Newest first: each one passes the checks `panelLiveConfig` applies. */
  readonly releases: readonly LiveConfig[];
  readonly skipped: number;
}

/** The newest releases, each checked as `panelLiveConfig` checks it (step 94g3). */
export async function releaseHistory(client: PrismaClient, production: boolean): Promise<ReleaseHistory> {
  const rows = await client.configRelease.findMany({ orderBy: { issuedAt: 'desc' }, take: RELEASE_HISTORY_ROWS, select: RELEASE_COLUMNS });
  const releases: LiveConfig[] = [];
  for (const row of rows) {
    const checked = checkRelease(row, releaseKeys(production), null);
    if (typeof checked !== 'string') releases.push(checked);
  }
  return { releases, skipped: rows.length - releases.length };
}

/** One release by its id, or "bundled" for the bundled file, if it passes the checks; else null. */
export async function releaseConfig(client: PrismaClient, production: boolean, id: string): Promise<LiveConfig | null> {
  if (id === 'bundled') return bundledConfig();
  const row = await client.configRelease.findUnique({ where: { id }, select: RELEASE_COLUMNS });
  if (row === null) return null;
  const checked = checkRelease(row, releaseKeys(production), null);
  return typeof checked === 'string' ? null : checked;
}

/**
 * The active TVs (a licence check within `ACTIVE_TV_DAYS`, the app health's own count) that share
 * what a rule matches: the platform, the version (`''` when the TV never sent one, so no version
 * range matches it) and the country of its last check (null when unknown).
 */
export interface TvGroup {
  readonly platform: string;
  readonly version: string;
  readonly country: string | null;
  readonly tvs: number;
}

/** The active TVs at `now`, grouped: one GROUP BY on `Trial`, read with `client`. */
export async function activeTvGroups(client: PrismaClient, now: number): Promise<TvGroup[]> {
  const rows = await client.trial.groupBy({
    by: ['platform', 'lastAppVersion', 'country'],
    where: { lastCheckAt: { gte: new Date(now - ACTIVE_TV_DAYS * 86_400_000) } },
    _count: { _all: true },
  });
  return rows.map((row) => ({ platform: row.platform, version: row.lastAppVersion ?? '', country: row.country, tvs: row._count._all }));
}

/** The active TVs of one country; null: neither their store nor their address gave one. */
export interface CountryTvs {
  readonly country: string | null;
  readonly tvs: number;
}

/**
 * The active TVs at `now` by country, the most first: the country a TV's store says, which decides
 * where Lablo is offered, else the one its last check came from.
 */
export function activeTvsByCountry(client: PrismaClient, now: number): Promise<CountryTvs[]> {
  return client.$queryRaw<CountryTvs[]>`
    SELECT COALESCE(t."storeCountry", t."country") AS "country", count(*)::int AS "tvs"
    FROM "Trial" AS t
    WHERE t."lastCheckAt" >= ${new Date(now - ACTIVE_TV_DAYS * 86_400_000)}::timestamp(3)
    GROUP BY 1 ORDER BY 2 DESC, 1 NULLS LAST`;
}

/**
 * About how many active TVs a rule's match takes in. "About": a TV's group has the country of its
 * last check, while the lock matches the country its trial began in (`lockCountry`).
 */
export function tvsMatching(groups: readonly TvGroup[], match: RuleMatch): number {
  let tvs = 0;
  for (const group of groups) if (matchesRule(match, group)) tvs += group.tvs;
  return tvs;
}

/** How many active TVs of `platform` run a version older than `version`: the ones a forced update asks. */
export function tvsBelow(groups: readonly TvGroup[], platform: string, version: string): number {
  let tvs = 0;
  for (const group of groups) if (group.platform === platform && compareVersions(group.version, version) < 0) tvs += group.tvs;
  return tvs;
}
