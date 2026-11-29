/**
 * The walk over the stored guides for the extras worker (RELAY step 62b, PLAN-2 §6.0): every
 * guide's current generation, read-only, in chunks, for 68c's guide scan and the features after it.
 *
 * - **Which generation:** each guide's active `gen` from `epg_meta` (generation 0, nothing stored
 *   yet, is skipped), the guides in rank order then by id, as the query worker orders them. Read at
 *   the start of each walk, so a walk after a refresh reads the refreshed guide: no message from
 *   the app is needed, and none can be missed.
 * - **Chunks:** `SCAN_CHUNK` buckets (channel-days) per readonly transaction, read with
 *   `getAllKeys` and `getAll` over the generation's key range from the last key read: one round
 *   trip per chunk, not one per bucket, and a refresh's writes interleave between chunks.
 * - **A guide refreshed mid-pass:** each chunk's transaction reads the guide's `epg_meta` record
 *   first. A refresh commits its new generation (the meta moves on) before it deletes the old one,
 *   so while the meta still names the pass's generation, the chunk read in the same transaction is
 *   whole. When it names another, that guide's pass starts again on the new one (at most
 *   `MAX_PASSES` passes, then `GuideScanError` `swapped`); when the guide is gone (deleted, or
 *   back to generation 0), the guide is dropped. A pass gives its result only once it has read its
 *   whole generation, so a walk never mixes two generations of a guide.
 * - **A skipped pass** (`GuideVisit.skip`, step 68c's cache): nothing of that generation is read
 *   and no checkpoint runs for it; its `end` answers in the guide's place.
 * - **Between chunks:** `checkpoint` (the extras service passes the ingest's `Throttle`: it pauses
 *   while the UI is busy and yields a task every 50 ms, so cancel and busy messages get through).
 *
 * Writes nothing. ES2019 for the Chromium 68 extras worker.
 */

import type { EpgBucket } from '@lablo/core';
import type { EpgMeta } from './epg-store';
import { getEpgMetas } from './epg-store';
import { onSuccess, transact } from './idb';
import type { CancelToken } from './rpc';
import { NEVER } from './rpc';
import { STORE } from './schema';

/** Buckets per chunk: about 1,900 programmes at the scale fixture's 19 a bucket. */
export const SCAN_CHUNK = 100;
/** Passes over one guide in one walk before it gives up (each restart needs a committed refresh). */
export const MAX_PASSES = 3;

/** One pass over a guide's generation: shown each bucket, asked for its result once it has seen them all. */
export interface GuideVisit<R> {
  /** Nothing of this generation needs reading (step 68c: what the visit wants is cached): `end` answers at once. */
  readonly skip?: boolean;
  /** One stored bucket (a channel's programmes starting on one UTC day), in key order: channel, then day. */
  bucket(bucket: EpgBucket): void;
  /** What the pass found, once it has read the whole generation. */
  end(): R;
}

/**
 * The generation a pass reads. `updatedAt` is its commit time (`EpgMeta.updatedAt`): with `gen` it
 * names the generation for good, since a guide deleted and stored again starts at generation 1.
 */
export interface GuidePass {
  readonly epgSrc: string;
  readonly gen: number;
  readonly updatedAt: number | null;
}

/** A guide's generation and what its pass found. */
export interface GuideFound<R> {
  readonly epgSrc: string;
  readonly gen: number;
  readonly found: R;
}

export interface WalkResult<R> {
  /** The guides whose pass read their whole generation, in rank order. */
  readonly guides: GuideFound<R>[];
  /** Buckets read, the passes that restarted included. */
  readonly buckets: number;
  /** Passes started again on a newer generation. */
  readonly restarts: number;
}

export interface WalkOptions {
  /** Stops the walk (`CancelError`). */
  readonly token?: CancelToken;
  /** Runs before each chunk is read; may wait, and rejects to stop the walk. */
  readonly checkpoint?: (token: CancelToken) => Promise<void>;
  /** Buckets per chunk (default `SCAN_CHUNK`). */
  readonly chunk?: number;
}

/** Why a walk gave up: `swapped`, a guide whose generation changed in each of `MAX_PASSES` passes. */
export class GuideScanError extends Error {
  readonly code = 'swapped';
  constructor(readonly epgSrc: string) {
    super(`The guide changed during ${MAX_PASSES} passes`);
    this.name = 'GuideScanError';
  }
}

/** A stored bucket without its key's channel and day (epg-store.ts writes it so). */
type StoredBucket = Omit<EpgBucket, 'channel' | 'day' | 'merge'>;

/** One chunk: the guide's generation now and its commit time, and (while it is still the pass's) the buckets read. */
interface Chunk {
  readonly gen: number;
  readonly updatedAt: number | null;
  readonly keys: IDBValidKey[];
  readonly values: StoredBucket[];
}

/** Reads `chunk` buckets of `epgSrc`'s generation `gen` after `after` (null: from its start), checking the meta first. */
function readChunk(db: IDBDatabase, epgSrc: string, gen: number, after: IDBValidKey | null, chunk: number): Promise<Chunk> {
  return transact<Chunk>(db, [STORE.epgMeta, STORE.epgBuckets], 'readonly', (tx, done) => {
    onSuccess(tx.objectStore(STORE.epgMeta).get(epgSrc), (value) => {
      const meta = value as EpgMeta | undefined;
      const now = meta?.gen ?? 0;
      done({ gen: now, updatedAt: meta?.updatedAt ?? null, keys: [], values: [] });
      if (now !== gen) return;
      const upper = [epgSrc, gen, []];
      const range = after === null ? IDBKeyRange.bound([epgSrc, gen], upper) : IDBKeyRange.bound(after, upper, true, false);
      const store = tx.objectStore(STORE.epgBuckets);
      onSuccess(store.getAllKeys(range, chunk), (keys) => {
        onSuccess(store.getAll(range, chunk), (values) => done({ gen, updatedAt: meta?.updatedAt ?? null, keys, values: values as StoredBucket[] }));
      });
    });
  });
}

const free = (): Promise<void> => Promise.resolve();

/**
 * Walks every guide's current generation (see the module comment), giving each bucket to the
 * visit `visit` made for its pass. Rejects with `CancelError` once `token` is cancelled, with
 * `GuideScanError` for a guide that keeps changing, or with the database's error.
 */
export async function walkGuides<R>(db: IDBDatabase, visit: (guide: GuidePass) => GuideVisit<R>, options: WalkOptions = {}): Promise<WalkResult<R>> {
  const token = options.token ?? NEVER;
  const checkpoint = options.checkpoint ?? free;
  const chunk = options.chunk ?? SCAN_CHUNK;
  token.throwIfCancelled();
  const metas = (await getEpgMetas(db)).filter((m) => m.gen > 0).sort((a, b) => a.rank - b.rank || (a.epgSrc < b.epgSrc ? -1 : a.epgSrc > b.epgSrc ? 1 : 0));
  const guides: GuideFound<R>[] = [];
  let buckets = 0;
  let restarts = 0;
  for (const meta of metas) {
    const epgSrc = meta.epgSrc;
    let gen = meta.gen;
    let passes = 1;
    let pass = visit({ epgSrc, gen, updatedAt: meta.updatedAt });
    let after: IDBValidKey | null = null;
    for (;;) {
      if (pass.skip === true) {
        guides.push({ epgSrc, gen, found: pass.end() });
        break;
      }
      await checkpoint(token);
      // (The throttle's checkpoint throws once cancelled; one that resolves anyway can't read on.)
      token.throwIfCancelled();
      const read = await readChunk(db, epgSrc, gen, after, chunk);
      if (read.gen !== gen) {
        // Gone (deleted, or nothing stored any more): dropped.
        if (read.gen === 0) break;
        if (passes === MAX_PASSES) throw new GuideScanError(epgSrc);
        passes++;
        restarts++;
        gen = read.gen;
        pass = visit({ epgSrc, gen, updatedAt: read.updatedAt });
        after = null;
        continue;
      }
      for (let i = 0; i < read.values.length; i++) {
        const key = read.keys[i] as [string, number, string, number];
        pass.bucket({ channel: key[2], day: key[3], ...read.values[i]!, merge: false });
      }
      buckets += read.values.length;
      if (read.keys.length < chunk) {
        guides.push({ epgSrc, gen, found: pass.end() });
        break;
      }
      after = read.keys[read.keys.length - 1]!;
    }
  }
  return { guides, buckets, restarts };
}
