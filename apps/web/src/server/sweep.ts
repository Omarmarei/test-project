/**
 * What the sweeps of old rows with files share (RELAY step 98d2): the pairings', the backups' and
 * the sync slots'. A route runs one on its way to its own work, the daily job runs each once a day.
 */
import type { BlobStore } from './blob-store';
import { errorKind } from './health';

/** The files deleted at the same time. */
export const BLOBS_AT_ONCE = 10;

/**
 * Deletes the blobs `keys`, `BLOBS_AT_ONCE` at a time. After a group with a failure it starts no
 * other (a store that is down costs one time limit, not one a file): the keys that went, and the
 * first error or null.
 */
export async function deleteBlobs(blobs: Pick<BlobStore, 'delete'>, keys: readonly string[]): Promise<{ readonly gone: string[]; readonly error: unknown }> {
  const gone: string[] = [];
  for (let from = 0; from < keys.length; from += BLOBS_AT_ONCE) {
    const group = keys.slice(from, from + BLOBS_AT_ONCE);
    const settled = await Promise.allSettled(group.map((key) => blobs.delete(key)));
    gone.push(...group.filter((_, i) => settled[i]!.status === 'fulfilled'));
    const failed = settled.find((each) => each.status === 'rejected');
    if (failed !== undefined) return { gone, error: failed.reason ?? new Error('a blob was not deleted') };
  }
  return { gone, error: null };
}

/** A route's sweep: a failure is logged by its error's kind and never refuses the caller. */
export async function sweepOnTheWay(route: string, sweep: () => Promise<unknown>): Promise<void> {
  try {
    await sweep();
  } catch (error) {
    console.error(`${route}: the sweep failed (${errorKind(error)})`);
  }
}
