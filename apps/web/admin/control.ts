/**
 * The control room (RELAY step 94g; admin-panel.md §9): what the panel's `/control` page reads and
 * checks. 94g1 gives it the live config as the panel sees it and the upload's check (`checkUpload`
 * in src/server/live-config.ts: the production keys only, newer than the live config and the
 * bundled file). 94g2 adds the drafts and the impact preview, 94g3 the upload's write and the
 * rollback, 94g4 the takedowns.
 */
import type { RuleMatch } from '@lablo/protocol';
import { compareVersions, matchesRule } from '@lablo/protocol';
import type { PrismaClient } from '../src/generated/prisma/client';
import { ACTIVE_TV_DAYS } from '../src/server/daily-stats';
import type { LiveConfig } from '../src/server/live-config';
import { LIVE_CONFIG_ROWS, pickConfig } from '../src/server/live-config';

export type { LiveConfig, LiveConfigSource, UploadCheck, UploadRefusal, UploadRelease } from '../src/server/live-config';
export { checkUpload, UPLOAD_AHEAD_MS, UPLOAD_MAX_CHARS, uploadKeys } from '../src/server/live-config';

/**
 * The live config as the panel sees it, read with `client`: the newest release that passes
 * `liveConfig()`'s checks, else the bundled file. The token-keys check is left out (the panel has
 * no licence key: `checkUpload` checks an upload's token keys against the bundled file instead).
 */
export async function panelLiveConfig(client: PrismaClient, production: boolean): Promise<LiveConfig> {
  const rows = await client.configRelease.findMany({ orderBy: { issuedAt: 'desc' }, take: LIVE_CONFIG_ROWS, select: { id: true, doc: true, sig: true, issuedAt: true, expiresAt: true } });
  return pickConfig(rows, { production, licenceKey: () => null, log: () => undefined });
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
