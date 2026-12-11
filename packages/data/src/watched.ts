/**
 * What was watched (RELAY step 92c): the movies and shows played, newest first, in the profile's
 * optional field `watched` (no field when there are none, so no version bump). Movies and Series
 * list them in their "Watched" entry, after "Continue watching".
 *
 * - **An entry** is `{ key, kind, updated }`: a movie's ContentKey with kind `movie`, or a show's
 *   with kind `series` (an episode played counts its show), and when it started playing (epoch ms).
 * - **Written when an item starts playing** (Omar, 2026-12-11), whether it is then finished or not:
 *   main's `{ kind: 'watched' }` edit, with the caller's `now` (the edit is pure, as favourites'
 *   `added`).
 * - **Each key once**, newest first: a key played again moves first with its new time.
 * - **At most `MAX_WATCHED`** for the main viewer, `VIEWER_CAPS.watched` for viewers 2 to 5 (each
 *   viewer has its own, as its places and shows): a new one past it drops the one played longest
 *   ago.
 * - **A source's:** its removal takes its entries (`source-removal.ts`). **Sync** carries them in
 *   the `watch` section (`w:<key>`), **the backup** in the document.
 *
 * Main reads them through `@lablo/data/client`, so this module imports nothing at run time.
 */

/** What an entry is: a movie, or a show (any of its episodes played). */
export type WatchedKind = 'movie' | 'series';

/** One movie or show watched. */
export interface WatchedEntry {
  /** The movie's or the show's ContentKey. */
  key: string;
  kind: WatchedKind;
  /** When it started playing (epoch ms). */
  updated: number;
}

/** Whether `value` is an entry this version keeps. */
export function isWatchedEntry(value: unknown): value is WatchedEntry {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Record<string, unknown>;
  const updated = entry['updated'];
  return typeof entry['key'] === 'string' && entry['key'] !== '' && (entry['kind'] === 'movie' || entry['kind'] === 'series') && typeof updated === 'number' && isFinite(updated) && updated >= 0;
}

/**
 * The entries a stored `watched` field holds, as kept: each one a copy of its own fields, the ones
 * that aren't entries left out, each key once (its first, the newest). `[]` for no field.
 */
export function watchedOf(value: unknown): WatchedEntry[] {
  const out: WatchedEntry[] = [];
  if (!Array.isArray(value)) return out;
  // (A stored key may be any text: no object's inherited names.)
  const seen = Object.create(null) as Record<string, true>;
  for (let i = 0; i < value.length; i += 1) {
    const entry: unknown = value[i];
    if (!isWatchedEntry(entry) || seen[entry.key] === true) continue;
    seen[entry.key] = true;
    out.push({ key: entry.key, kind: entry.kind, updated: entry.updated });
  }
  return out;
}

/**
 * `watched` with `entry` first and its key's entry before taken out, at most `cap` (a new array),
 * or `null` when `entry` leads it already, the same in every field.
 */
export function withWatched(watched: readonly WatchedEntry[], entry: WatchedEntry, cap: number): WatchedEntry[] | null {
  const first = watched[0];
  if (first !== undefined && first.key === entry.key && first.kind === entry.kind && first.updated === entry.updated) return null;
  const next: WatchedEntry[] = [{ key: entry.key, kind: entry.kind, updated: entry.updated }];
  for (let i = 0; i < watched.length && next.length < cap; i += 1) if (watched[i]!.key !== entry.key) next.push(watched[i]!);
  return next;
}
