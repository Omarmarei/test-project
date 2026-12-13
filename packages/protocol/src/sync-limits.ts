/**
 * Sync across TVs: the sections, the caps and the timings (ADR-018 §A, §D and §G; RELAY step 80b1),
 * in a module of their own: no schema, so the TV's sync worker reads them without zod
 * (`@lablo/protocol/sync-limits`). sync.ts re-exports them for the server.
 */

/**
 * The sections (ADR-018 §A), each sealed under its own key in its own opaque slot. Step 81g4's
 * viewer profiles add `viewers` (viewers 2 to 5 themselves; their items ride in fav, watch and
 * recent); a name is a lower-case letter, then up to 15 lower-case letters or digits, never `id`
 * (`@lablo/crypto`'s `syncKeys` refuses the rest).
 */
export const SYNC_SECTIONS = ['fav', 'lineup', 'watch', 'recent', 'settings', 'parental', 'sources', 'viewers'] as const;
export type SyncSection = (typeof SYNC_SECTIONS)[number];

/** The documents' format (ADR-018 §E's `v`): a TV that meets a higher one neither applies nor pushes that section. */
export const SYNC_DOC_VERSION = 1;

/** One envelope's JSON (the backup's `BACKUP_BODY_MAX_BYTES`, 512 KB). */
export const SYNC_ENVELOPE_MAX_BYTES = 524288;
/** The ciphertext's bytes: the envelope less 1 KB for its other fields. */
export const SYNC_CT_MAX_BYTES = Math.floor(((SYNC_ENVELOPE_MAX_BYTES - 1024) * 3) / 4);
/** A push's JSON body: 1 MB. */
export const SYNC_PUSH_MAX_BYTES = 1048576;
/** A pull's JSON body (its `have` map and the proof): 4 KB. */
export const SYNC_PULL_MAX_BYTES = 4096;
/** A household's envelopes together: 2 MB. */
export const SYNC_HOUSEHOLD_MAX_BYTES = 2097152;
/** A household's slots: eight sections now (step 81g4's `viewers` the eighth), room for more. */
export const SYNC_SLOTS_MAX = 16;
/** The highest revision (a Postgres `integer`). */
export const SYNC_REV_MAX = 2147483647;

/** The TV pulls at its start and every 30 minutes (RELAY step 97: it was 5). */
export const SYNC_PULL_MS = 1800000;
/** It pushes 30 s after the last edit… */
export const SYNC_PUSH_DEBOUNCE_MS = 30000;
/** …and at most once a minute. */
export const SYNC_PUSH_MIN_MS = 60000;
/** A conflict pulls, merges and pushes again, at most this many times in a row. */
export const SYNC_PUSH_TRIES = 3;

/** Per caller address: at most 60 pulls and 60 pushes in 10 minutes. */
export const SYNC_RATE_MAX = 60;
export const SYNC_RATE_WINDOW_MS = 600000;
/** A household's slots with no push for 180 days are swept; a tombstone is dropped after as long (the backup's number). */
export const SYNC_KEEP_DAYS = 180;
