/**
 * Sync across TVs (ADR-018 §C and §D; RELAY step 80b2): `POST /v1/sync/pull` and `/v1/sync/push`.
 * A household's seated TVs keep up to 16 opaque slots here, each an envelope sealed on a TV under a
 * key from the household key, with a revision per slot.
 *
 * **Who:** each call carries the seat list's proof. The server answers only a TV it knows, seated
 * in that household, with that household's `auth`: anything else is 401, an unknown household 404.
 *
 * **What the server holds:** per slot a `SyncSlot` row (the household, the slot's id, its revision,
 * the blob's id, the envelope's size, the latest write's date) and the envelope in the blob store at
 * `sync/<householdId>/<slot>/<blob>`. It can't open an envelope, name a slot's section, or tell one
 * TV's write from another's: the row keeps no TV.
 *
 * **A push** writes each slot on its own, against the revision the TV made it on (`base`):
 * 1. the envelope goes to a blob of a new random id (never a live blob's key, so a losing push
 *    can't overwrite, then delete, the winner's: ADR-018 §D named blobs by revision, step 80b2);
 * 2. under the household row's lock, the caps are checked again and one statement moves the row
 *    from `base` to `base + 1` (`base` the household's floor: the row is made; an existing row
 *    refuses);
 * 3. it took: the old blob is deleted; it didn't: the new one is, and the answer is `conflict` with
 *    the slot's revision now (the floor when there is none).
 *
 * So a reader never meets a row whose blob is gone for good (a pull that meets a blob a push has
 * just replaced reads the row again), and two pushes on one `base` give one `stored` and one
 * `conflict`. A push that would take the household past 16 slots or 2 MB is refused whole (413).
 *
 * **Retention:** a household's slots with no push for 180 days go at a later push (`sweepSync`):
 * the rows under the household's lock, then their blobs. A blob that fails to go after its row
 * (here or after a push) stays behind, unread: ciphertext under a key the server never had.
 *
 * **The floor** (step 80e3): the sweep sets the household's `syncFloor` to the highest revision it
 * deletes, and a slot the household doesn't have is at the floor. So revisions keep rising across
 * a sweep, a TV's `have` never names one from before it, and the pull's `floor` tells a TV whose
 * base predates the sweep (at or below it) to merge as a first sync (ADR-018 §D and §G).
 *
 * Both routes are rate-limited per caller address, through `rateKey` (never the address), and
 * answer any origin (the TV's page is `file://` or the platform's own scheme).
 */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { toBase64Url, tokenHash, utf8 } from '@lablo/crypto';
import type { SyncEnvelopeWire, SyncPulledSlot, SyncPushedSlot } from '@lablo/protocol/sync';
import {
  SYNC_HOUSEHOLD_MAX_BYTES,
  SYNC_KEEP_DAYS,
  SYNC_PULL_MAX_BYTES,
  SYNC_PUSH_MAX_BYTES,
  SYNC_RATE_MAX,
  SYNC_RATE_WINDOW_MS,
  SYNC_SLOTS_MAX,
  syncEnvelopeSchema,
  syncPullRequestSchema,
  syncPushRequestSchema,
} from '@lablo/protocol/sync';
import type { PrismaClient } from '../generated/prisma/client';
import type { BlobStore } from './blob-store';
import { db } from './db';
import { errorKind } from './health';
import { apiError, callerKey, json, readBody, TV_CORS } from './http';
import type { RateLimiter, RateRule } from './rate-limit';
import { rateKey, retryAfterSeconds } from './rate-limit';
import { services } from './services';
import { deleteBlobs, sweepOnTheWay } from './sweep';

/** How long a household's slots live after its latest push (ADR-018 §D, the backup's number). */
export const SYNC_TTL_MS = SYNC_KEEP_DAYS * 86_400_000;
/** How many idle households one push may sweep. */
export const SYNC_SWEEP_MAX = 20;
/** How many times a pull reads a slot whose blob a push keeps replacing before it gives up (503). */
export const SYNC_READ_TRIES = 3;

/** Each route's rate limit per caller: a TV pulls every 5 minutes and pushes at most once a minute. */
export const SYNC_LIMITS: Readonly<Record<'pull' | 'push', { readonly scope: string; readonly rule: RateRule }>> = {
  /** Each instance counts its own pulls (step 98d1). */
  pull: { scope: 'sync-pull', rule: { limit: SYNC_RATE_MAX, windowMs: SYNC_RATE_WINDOW_MS, counted: 'here' } },
  push: { scope: 'sync-push', rule: { limit: SYNC_RATE_MAX, windowMs: SYNC_RATE_WINDOW_MS } },
};

export interface SyncDeps {
  readonly db: () => PrismaClient;
  readonly blobs: BlobStore;
  readonly limiter: RateLimiter;
  readonly rateSecret: string;
  readonly now: () => number;
}

/** The blob of a slot's envelope. */
export function syncBlobKey(householdId: string, slot: string, blob: string): string {
  return `sync/${householdId}/${slot}/${blob}`;
}

/** A new blob's id: 16 random bytes, base64url. */
function newBlobId(): string {
  return toBase64Url(new Uint8Array(randomBytes(16)));
}

/** Two stored hashes compared in constant time. */
function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Counts the request against the caller's limit: null to go ahead, else the 429 answer. */
async function limited(deps: SyncDeps, request: Request, which: keyof typeof SYNC_LIMITS): Promise<Response | null> {
  const { scope, rule } = SYNC_LIMITS[which];
  const decision = await deps.limiter.limit(rateKey(scope, callerKey(request.headers), deps.rateSecret), rule);
  return decision.ok ? null : apiError(429, 'rate_limited', { ...TV_CORS, 'retry-after': retryAfterSeconds(decision) });
}

interface Proof {
  readonly tvId: string;
  readonly secret: string;
  readonly householdId: string;
  readonly auth: string;
}

/**
 * Null for a TV the server knows (its secret), seated in the household the proof names, which has
 * that `auth`; else the refusal: 401, or 404 for a household the server doesn't know. A TV the
 * panel blocked, or one of a household it froze, has proved all that and is refused too (403
 * `blocked`, step 98e1), as the licence routes do (`refusalOf`, licence.ts): what the household
 * keeps here stays, and the TV asks again, so an unblocked one syncs on.
 */
async function refusedSeat(deps: SyncDeps, proof: Proof): Promise<Response | null> {
  const client = deps.db();
  // The schema took each as 32 bytes of base64url, so each has a hash.
  const tv = await client.trial.findUnique({ where: { tvIdHash: tokenHash(proof.tvId)! }, select: { secretHash: true, blockedAt: true, seat: { select: { householdId: true } } } });
  if (tv === null || !sameHash(tv.secretHash, tokenHash(proof.secret)!)) return apiError(401, 'unauthorized', TV_CORS);
  const home = await client.household.findUnique({ where: { id: proof.householdId }, select: { authHash: true, frozenAt: true } });
  if (home === null) return apiError(404, 'not_found', TV_CORS);
  if (!sameHash(home.authHash, tokenHash(proof.auth)!)) return apiError(401, 'unauthorized', TV_CORS);
  if (tv.seat?.householdId !== proof.householdId) return apiError(401, 'unauthorized', TV_CORS);
  if (tv.blockedAt !== null || home.frozenAt !== null) return apiError(403, 'blocked', TV_CORS);
  return null;
}

interface SlotRow {
  readonly slot: string;
  readonly rev: number;
  readonly blob: string;
  readonly size: number;
  readonly updatedAt: Date;
}

const SLOT_FIELDS = { slot: true, rev: true, blob: true, size: true, updatedAt: true } as const;

/** The household's slots by id. */
async function slotsOf(client: Pick<PrismaClient, 'syncSlot'>, householdId: string): Promise<Map<string, SlotRow>> {
  const rows = await client.syncSlot.findMany({ where: { householdId }, select: SLOT_FIELDS, orderBy: { slot: 'asc' } });
  return new Map(rows.map((row) => [row.slot, row]));
}

/** Whether the household's slots, with `pushed` stored over them, would pass a cap: 16 slots, or 2 MB together. */
function overCaps(rows: ReadonlyMap<string, SlotRow>, pushed: readonly { readonly slot: string; readonly bytes: Uint8Array }[]): boolean {
  const sizes = new Map([...rows.values()].map((row) => [row.slot, row.size]));
  for (const { slot, bytes } of pushed) sizes.set(slot, bytes.length);
  let total = 0;
  for (const size of sizes.values()) total += size;
  return sizes.size > SYNC_SLOTS_MAX || total > SYNC_HOUSEHOLD_MAX_BYTES;
}

/**
 * Locks the household's row until the transaction ends (its pushes and its sweep take turns), and
 * reads its floor under the lock.
 */
async function lockHousehold(tx: Pick<PrismaClient, '$queryRaw'>, householdId: string): Promise<number> {
  const [row] = await tx.$queryRaw<{ syncFloor: number }[]>`SELECT "syncFloor" FROM "Household" WHERE "id" = ${householdId} FOR UPDATE`;
  return row!.syncFloor;
}

/** The household's floor: the revision of a slot it doesn't have. */
async function floorOf(client: Pick<PrismaClient, 'household'>, householdId: string): Promise<number> {
  return (await client.household.findUniqueOrThrow({ where: { id: householdId }, select: { syncFloor: true } })).syncFloor;
}

/**
 * Deletes the slots of at most `max` households with no push for `SYNC_TTL_MS`, the longest idle
 * first: under each household's lock its rows, if still idle, raising its floor to the highest
 * revision among them, then their blobs. How many slots went.
 */
export async function sweepSync(deps: Pick<SyncDeps, 'db' | 'blobs'>, now: number, max: number = SYNC_SWEEP_MAX): Promise<number> {
  const cutoff = new Date(now - SYNC_TTL_MS);
  const client = deps.db();
  const idle = await client.syncSlot.groupBy({
    by: ['householdId'],
    having: { updatedAt: { _max: { lte: cutoff } } },
    orderBy: [{ _max: { updatedAt: 'asc' } }, { householdId: 'asc' }],
    take: max,
  });
  let swept = 0;
  for (const { householdId } of idle) {
    const gone = await client.$transaction(async (tx) => {
      await lockHousehold(tx, householdId);
      const rows = [...(await slotsOf(tx, householdId)).values()];
      // Only while still idle (a push since keeps them all), and only once (a sweep that went
      // first has taken them, and the floor stays where it set it).
      if (rows.length === 0 || rows.some((row) => row.updatedAt > cutoff)) return [];
      // Every row is above the floor (made at floor + 1, moved only up), so the highest raises it.
      const syncFloor = Math.max(...rows.map((row) => row.rev));
      await tx.household.update({ where: { id: householdId }, data: { syncFloor } });
      await tx.syncSlot.deleteMany({ where: { householdId } });
      return rows;
    });
    const { error } = await deleteBlobs(
      deps.blobs,
      gone.map((row) => syncBlobKey(householdId, row.slot, row.blob)),
    );
    if (error !== null) throw error;
    swept += gone.length;
  }
  return swept;
}

/** An envelope as its blob keeps it: its JSON, only the fields the schema read. */
function envelopeBytes(envelope: SyncEnvelopeWire): Uint8Array {
  return utf8(JSON.stringify({ v: envelope.v, nonce: envelope.nonce, ct: envelope.ct }));
}

/**
 * A slot as the pull answers it: its envelope only when its revision isn't the TV's. A blob that a
 * push has replaced since the row was read is read again from the row; null when the slot is gone.
 */
async function pulledSlot(deps: SyncDeps, householdId: string, have: number | undefined, first: SlotRow): Promise<SyncPulledSlot | null> {
  let row = first;
  for (let tries = 1; ; tries++) {
    const at = row.updatedAt.getTime();
    if (have === row.rev) return { rev: row.rev, at };
    const bytes = await deps.blobs.get(syncBlobKey(householdId, row.slot, row.blob));
    if (bytes !== null) return { rev: row.rev, at, envelope: syncEnvelopeSchema.parse(JSON.parse(new TextDecoder().decode(bytes))) };
    if (tries >= SYNC_READ_TRIES) throw new Error('a sync slot kept changing');
    const again = await deps.db().syncSlot.findUnique({ where: { householdId_slot: { householdId, slot: row.slot } }, select: SLOT_FIELDS });
    if (again === null) return null;
    if (again.blob === row.blob) throw new Error('a sync slot’s blob is missing');
    row = again;
  }
}

/**
 * `POST /v1/sync/pull`: the household's floor and its slots, each with its envelope when the TV's
 * revision differs. The floor is read first: a sweep after it leaves the slots out, and the TV's
 * push on that floor is then a conflict at the new one (never a floor above a slot it lists).
 */
export async function pullSync(deps: SyncDeps, request: Request): Promise<Response> {
  const refused = await limited(deps, request, 'pull');
  if (refused !== null) return refused;
  const body = await readBody(request, SYNC_PULL_MAX_BYTES, syncPullRequestSchema, TV_CORS);
  if (!body.ok) return body.response;
  const seat = await refusedSeat(deps, body.value);
  if (seat !== null) return seat;
  const { householdId, have } = body.value;
  const haveOf = new Map(Object.entries(have));
  const floor = await floorOf(deps.db(), householdId);
  const slots: Record<string, SyncPulledSlot> = {};
  for (const row of (await slotsOf(deps.db(), householdId)).values()) {
    const pulled = await pulledSlot(deps, householdId, haveOf.get(row.slot), row);
    if (pulled !== null) slots[row.slot] = pulled;
  }
  return json({ now: deps.now(), floor, slots }, 200, TV_CORS);
}

interface Pushed {
  readonly slot: string;
  readonly base: number;
  readonly bytes: Uint8Array;
}

interface Written extends Pushed {
  readonly blob: string;
}

/**
 * Stores each written slot that is still at its base, under the household's lock: `too_large` when
 * they would take it past a cap (nothing stored), else each slot's answer and the blob it left. A
 * slot the household doesn't have is at its floor, read under the lock (a sweep may have raised it).
 */
async function storeSlots(
  client: PrismaClient,
  householdId: string,
  written: readonly Written[],
  at: Date,
): Promise<'too_large' | { readonly answers: Record<string, SyncPushedSlot>; readonly unused: string[] }> {
  return client.$transaction(async (tx) => {
    const floor = await lockHousehold(tx, householdId);
    const rows = await slotsOf(tx, householdId);
    if (overCaps(rows, written)) return 'too_large' as const;
    const answers: Record<string, SyncPushedSlot> = {};
    const unused: string[] = [];
    for (const slot of written) {
      const row = rows.get(slot.slot);
      // One statement: the row moves from `base` to `base + 1`, or is made at floor + 1 from the floor.
      const moved =
        slot.base === floor
          ? await tx.$executeRaw`
              INSERT INTO "SyncSlot" ("householdId", "slot", "rev", "blob", "size", "updatedAt")
              VALUES (${householdId}, ${slot.slot}, ${slot.base + 1}, ${slot.blob}, ${slot.bytes.length}, ${at})
              ON CONFLICT ("householdId", "slot") DO NOTHING`
          : await tx.$executeRaw`
              UPDATE "SyncSlot" SET "rev" = ${slot.base + 1}, "blob" = ${slot.blob}, "size" = ${slot.bytes.length}, "updatedAt" = ${at}
              WHERE "householdId" = ${householdId} AND "slot" = ${slot.slot} AND "rev" = ${slot.base}`;
      if (moved === 1) {
        answers[slot.slot] = { state: 'stored', rev: slot.base + 1 };
        if (row !== undefined) unused.push(syncBlobKey(householdId, slot.slot, row.blob));
      } else {
        answers[slot.slot] = { state: 'conflict', rev: row?.rev ?? floor };
        unused.push(syncBlobKey(householdId, slot.slot, slot.blob));
      }
    }
    return { answers, unused };
  });
}

/**
 * `POST /v1/sync/push`: each slot stored at `base + 1` if it is still at `base` (a slot the
 * household doesn't have is at its floor), else a conflict with its revision now. 413 when the
 * household would pass 16 slots or 2 MB.
 */
export async function pushSync(deps: SyncDeps, request: Request): Promise<Response> {
  const refused = await limited(deps, request, 'push');
  if (refused !== null) return refused;
  const body = await readBody(request, SYNC_PUSH_MAX_BYTES, syncPushRequestSchema, TV_CORS);
  if (!body.ok) return body.response;
  const seat = await refusedSeat(deps, body.value);
  if (seat !== null) return seat;
  const { householdId } = body.value;
  const now = deps.now();
  await sweepOnTheWay('sync', () => sweepSync(deps, now));
  const pushed: Pushed[] = Object.entries(body.value.slots).map(([slot, { base, envelope }]) => ({ slot, base, bytes: envelopeBytes(envelope) }));
  const client = deps.db();
  const floor = await floorOf(client, householdId);
  const before = await slotsOf(client, householdId);
  if (overCaps(before, pushed)) return apiError(413, 'too_large', TV_CORS);
  // A slot already past its base is a conflict at once: nothing is written for it.
  const answers: Record<string, SyncPushedSlot> = {};
  const fresh: Pushed[] = [];
  for (const slot of pushed) {
    const rev = before.get(slot.slot)?.rev ?? floor;
    if (rev === slot.base) fresh.push(slot);
    else answers[slot.slot] = { state: 'conflict', rev };
  }
  const written: Written[] = [];
  let stored: Awaited<ReturnType<typeof storeSlots>> | undefined;
  try {
    for (const slot of fresh) {
      const blob = newBlobId();
      await deps.blobs.put(syncBlobKey(householdId, slot.slot, blob), slot.bytes);
      written.push({ ...slot, blob });
    }
    if (written.length > 0) stored = await storeSlots(client, householdId, written, new Date(now));
  } finally {
    // A failure, or 413: no row names the new blobs.
    if (stored === undefined || stored === 'too_large') {
      for (const slot of written) await deps.blobs.delete(syncBlobKey(householdId, slot.slot, slot.blob));
    }
  }
  if (stored === 'too_large') return apiError(413, 'too_large', TV_CORS);
  if (stored !== undefined) {
    Object.assign(answers, stored.answers);
    for (const key of stored.unused) await deps.blobs.delete(key);
  }
  return json({ now, slots: answers }, 200, TV_CORS);
}

/** The process's dependencies: the database when asked, the services and the clock. */
export function syncDeps(): SyncDeps {
  const { blobs, limiter, rateSecret } = services();
  return { db, blobs, limiter, rateSecret, now: Date.now };
}

/**
 * Runs a route's operation: 503 when the database or a service is missing or fails. Only the
 * error's kind reaches the log (a driver's message can name the host; no body is ever logged).
 */
export async function syncRoute(name: string, operation: (deps: SyncDeps) => Promise<Response>, deps: () => SyncDeps = syncDeps): Promise<Response> {
  try {
    return await operation(deps());
  } catch (error) {
    console.error(`sync: ${name} failed (${errorKind(error)})`);
    return apiError(503, 'unavailable', TV_CORS);
  }
}
