/**
 * The control room (RELAY step 94g; admin-panel.md §9): what the panel's `/control` page reads and
 * checks. 94g1 gives it the live config as the panel sees it and the upload's check (`checkUpload`
 * in src/server/live-config.ts: the production keys only, newer than the live config and the
 * bundled file). 94g2 adds the drafts, 94g3 the upload's write and the rollback, 94g4 the takedowns.
 */
import type { PrismaClient } from '../src/generated/prisma/client';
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
