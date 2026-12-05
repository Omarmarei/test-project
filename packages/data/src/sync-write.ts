/**
 * Each profile write stamps the sync state in its own transaction (ADR-018 §G; RELAY step 80d3b1).
 * The writer (`profile.ts`) calls `stampProfileWrite` beside its put, in a transaction over
 * `profile` and `kv`, so an edit and its stamp are kept or lost together.
 *
 * - **No `sync.ids` record** (this TV isn't syncing, or the record can't be read): nothing else is
 *   read and nothing is written.
 * - **Else** the state of each section the write touched (`touchedSections`: a field it reads is
 *   another object; none touched, nothing more is read) is read and the profile as the write
 *   leaves it is stamped in (`stampSections`): with the ids pruned to the profile before the write
 *   (`idsIn`: a removed source's local id can come back for a new one) and household time, this
 *   TV's `now` plus the record's offset. Each state the write changed is put back, and so are the
 *   ids, pruned to the profile after the write, when that drops one.
 * - **The documents** come as stored (any version) and are read as this version's
 *   (`migrateProfile`). One that can't be read (a newer app's, a broken one) counts as none: no
 *   profile before means no ids (nothing this TV can send or remove); none after, nothing is
 *   stamped.
 * - **A restore** (a backup, a snapshot; step 80d3b2) is stamped the same way with two changes: it
 *   removes nothing elsewhere (`withoutNewTombstones`: what it brings back is sent, and what other
 *   TVs added since stays and comes back at the next sync), and it keeps only the ids of what the
 *   profiles before and after it hold alike (`restoredIds`); the rest get theirs at the next sync.
 *
 * Imported by `profile.ts`, which this imports back (through `sync-state` too): only functions are
 * read across that cycle, at run time. Worker code: no `Map`, `Set` or `split`.
 */

import { onSuccess } from './idb';
import type { ProfileDoc } from './profile';
import { ProfileError, emptyProfile, migrateProfile } from './profile';
import { STORE } from './schema';
import type { SectionState, SyncIdsRecord } from './sync-state';
import { SYNC_IDS_KEY, idsIn, sectionStateOf, stampSections, syncIdsRecordOf, syncSectionKey, touchedSections, withoutNewTombstones } from './sync-state';
import type { SectionName } from './sync-sections';
import { restoredIds } from './sync-sources';

/** How a write is stamped. */
export interface StampOptions {
  /** A restore (a backup, a snapshot): it removes nothing elsewhere, and keeps only the ids the profiles agree on (see the header). */
  readonly restore?: boolean;
}

/** `doc` as this version's profile, or `null` when it is none, a newer app's or can't be read. */
function readable(doc: unknown): ProfileDoc | null {
  if (doc === undefined || doc === null) return null;
  try {
    const result = migrateProfile(doc);
    return result.newer ? null : (result.doc as ProfileDoc);
  } catch (error) {
    if (error instanceof ProfileError) return null;
    throw error;
  }
}

/**
 * Stamps a profile write into the sync state, in `tx` (over `profile` and `kv`): `before` is the
 * stored document the write replaces (`undefined`: none), `after` the one it puts, `now` this TV's
 * clock, `options.restore` for a restore (see the header).
 */
export function stampProfileWrite(tx: IDBTransaction, before: unknown, after: unknown, now: number, options: StampOptions = {}): void {
  const restore = options.restore === true;
  const kv = tx.objectStore(STORE.kv);
  onSuccess(kv.get(SYNC_IDS_KEY), (value) => {
    const record = syncIdsRecordOf(value);
    if (record === null) return;
    const next = readable(after);
    if (next === null) return;
    const previous = readable(before) ?? emptyProfile();
    const sections = touchedSections(previous, next);
    if (sections.length === 0) return;
    const pruned = idsIn(record.ids, previous);
    const ids = restore ? restoredIds(pruned, previous, next) : pruned;
    const states: { [S in SectionName]?: SectionState } = {};
    let left = sections.length;
    for (const section of sections) {
      onSuccess(kv.get(syncSectionKey(section)), (stored) => {
        const state = sectionStateOf(stored, section);
        if (state !== null) states[section] = state;
        left -= 1;
        if (left > 0) return;
        const edited = stampSections(states, next, ids, now + record.offset);
        const stamped = restore ? withoutNewTombstones(states, edited) : edited;
        for (const name of sections) {
          const out = stamped[name];
          if (out !== undefined && out !== states[name]) kv.put(out, syncSectionKey(name));
        }
        const kept = idsIn(ids, next);
        if (kept !== record.ids) kv.put({ ids: kept, offset: record.offset } satisfies SyncIdsRecord, SYNC_IDS_KEY);
      });
    }
  });
}
