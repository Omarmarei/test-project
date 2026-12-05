/**
 * Sync across TVs: the wire of `POST /v1/sync/pull` and `/v1/sync/push` (ADR-018 §C and §D, RELAY
 * step 80b1; the server is step 80b2, the TV's sync worker 80e).
 *
 * - **Who:** every call carries the seat list's proof (`tvFields`, `householdFields`). The server
 *   answers only a TV it knows, seated in that household, with that household's `auth`.
 * - **What:** opaque slots (32 bytes each, from the household key) holding envelopes sealed on
 *   the TV (`@lablo/crypto`'s `sealSection`), with a revision per slot. No field takes text a
 *   person typed: the server sees ciphertext, sizes, revisions and dates.
 *
 * Not in the protocol's index: the TV's sync worker imports `@lablo/protocol/sync`, and the
 * workers that import the index would carry these schemas (memory `iptv-zod-protocol-gotchas`).
 */
import * as z from 'zod/mini';
import { SYNC_CT_MAX_BYTES, SYNC_REV_MAX, SYNC_SLOTS_MAX } from './sync-limits';
import { base64UrlRange, bytes32, epochMs, householdFields, MAC_BYTES, nonce24, tvFields } from './wire';

// The sections, caps and timings live in a schema-free module the TV's sync worker reads.
export {
  SYNC_CT_MAX_BYTES,
  SYNC_DOC_VERSION,
  SYNC_ENVELOPE_MAX_BYTES,
  SYNC_HOUSEHOLD_MAX_BYTES,
  SYNC_KEEP_DAYS,
  SYNC_PULL_MAX_BYTES,
  SYNC_PULL_MS,
  SYNC_PUSH_DEBOUNCE_MS,
  SYNC_PUSH_MAX_BYTES,
  SYNC_PUSH_MIN_MS,
  SYNC_PUSH_TRIES,
  SYNC_RATE_MAX,
  SYNC_RATE_WINDOW_MS,
  SYNC_REV_MAX,
  SYNC_SECTIONS,
  SYNC_SLOTS_MAX,
} from './sync-limits';
export type { SyncSection } from './sync-limits';

/** A slot: b64url(HMAC-SHA256(hk, "sync.slot." + section)). The server can't tell which section. */
export const syncSlotId = bytes32;
/** A slot's revision: 1 at its first write. */
export const syncRev = z.int().check(z.gte(1), z.lte(SYNC_REV_MAX));
/** The revision a push was made on: the household's floor for a slot it doesn't have (0 until a sweep). */
const syncBase = z.int().check(z.gte(0), z.lte(SYNC_REV_MAX - 1));
/**
 * The household's floor (ADR-018 §D, step 80e3): the highest revision its latest sweep deleted, 0
 * before any. A slot the household doesn't have is at the floor.
 */
const syncFloor = z.int().check(z.gte(0), z.lte(SYNC_REV_MAX));

/** A sealed section: `{v: 1, nonce, ct: secretbox(gzip(JSON(document)), nonce, key(section))}`. */
export const syncEnvelopeSchema = z.object({
  v: z.literal(1),
  nonce: nonce24,
  ct: base64UrlRange(MAC_BYTES, SYNC_CT_MAX_BYTES),
});
export type SyncEnvelopeWire = z.infer<typeof syncEnvelopeSchema>;

/** A map by slot of `min` to `SYNC_SLOTS_MAX` entries. */
function bySlot<T extends z.ZodMiniType>(value: T, min: number) {
  return z.record(syncSlotId, value).check(
    z.refine((slots) => {
      const count = Object.keys(slots).length;
      return count >= min && count <= SYNC_SLOTS_MAX;
    }, `${min} to ${SYNC_SLOTS_MAX} slots`),
  );
}

/** `POST /v1/sync/pull`: the proof and the revision this TV has of each slot it has. */
export const syncPullRequestSchema = z.object({ ...tvFields, ...householdFields, have: bySlot(syncRev, 0) });
export type SyncPullRequest = z.infer<typeof syncPullRequestSchema>;

/** A slot as a pull answers it: its envelope only when its revision differs from the TV's. */
export const syncPulledSlotSchema = z.object({ rev: syncRev, at: epochMs, envelope: z.optional(syncEnvelopeSchema) });
export type SyncPulledSlot = z.infer<typeof syncPulledSlotSchema>;

/**
 * The pull's answer: the server's time (the TV's household time follows it), the household's floor
 * (a slot it doesn't list is at that revision; a TV whose base is at or below it merges as a first
 * sync) and every slot of the household.
 */
export const syncPullResponseSchema = z.object({ now: epochMs, floor: syncFloor, slots: bySlot(syncPulledSlotSchema, 0) });
export type SyncPullResponse = z.infer<typeof syncPullResponseSchema>;

/** `POST /v1/sync/push`: the proof and, per slot, the revision the envelope was made on. */
export const syncPushRequestSchema = z.object({
  ...tvFields,
  ...householdFields,
  slots: bySlot(z.object({ base: syncBase, envelope: syncEnvelopeSchema }), 1),
});
export type SyncPushRequest = z.infer<typeof syncPushRequestSchema>;

/**
 * A pushed slot's answer: `stored` under its new revision, or `conflict` with the slot's revision
 * now (the household's floor when the slot is gone, so the next push is on the floor). The TV
 * pulls, merges and pushes again.
 */
export const syncPushedSlotSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('stored'), rev: syncRev }),
  z.object({ state: z.literal('conflict'), rev: syncFloor }),
]);
export type SyncPushedSlot = z.infer<typeof syncPushedSlotSchema>;
export type SyncPushState = SyncPushedSlot['state'];

/** The push's answer: the server's time and each pushed slot's state. */
export const syncPushResponseSchema = z.object({ now: epochMs, slots: bySlot(syncPushedSlotSchema, 1) });
export type SyncPushResponse = z.infer<typeof syncPushResponseSchema>;
