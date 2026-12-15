/**
 * Recent searches (RELAY step 96p3, docs/design/ux-pass.md W8): the texts a viewer searched for
 * and then opened a result of, in the optional field `searches` (no field until the first, so no
 * version bump). Search lists them under its empty field; OK on one searches it again.
 *
 * - **Per viewer:** the main viewer's at the profile's top level, viewers 2 to 5 in `data`
 *   (viewers.ts' `VIEWER_FIELDS`). A kids viewer keeps none: query-service's `KIDS_EDITS` leaves
 *   the edits out.
 * - **This TV's only** (the spec's default while Omar's choice is open): no sync section carries
 *   them, and the backup leaves them out (logins.ts' `backupDoc`), as they are what someone typed.
 *   Never in telemetry.
 * - **Newest first**, the latest `MAX_SEARCHES`, each once (letter case aside: the newest typing
 *   is kept), each as typed but trimmed; one longer than `MAX_SEARCH_CHARS` isn't kept.
 *
 * Main reads it through `@lablo/data/client`, so this module imports nothing at run time.
 */

/** Searches a viewer keeps. */
export const MAX_SEARCHES = 5;

/** A search's longest text kept: a longer one isn't. */
export const MAX_SEARCH_CHARS = 60;

/** The searches in `value` (a stored `searches`), newest first: texts only, the first `MAX_SEARCHES`. */
export function searchesOf(value: unknown): string[] {
  const out: string[] = [];
  if (!Array.isArray(value)) return out;
  for (let i = 0; i < value.length && out.length < MAX_SEARCHES; i++) {
    const text: unknown = value[i];
    if (typeof text === 'string' && text !== '') out.push(text);
  }
  return out;
}

/**
 * The searches once `text` was searched for and opened: `stored`'s texts with `text` (trimmed)
 * first and its earlier copy out, or `null` for no write (not a text, blank, longer than
 * `MAX_SEARCH_CHARS`, or first already as typed). The query worker runs it: kept small (its budget).
 */
export function withSearch(stored: unknown, text: unknown): string[] | null {
  const kept = typeof text === 'string' ? text.trim() : '';
  const list: unknown[] = Array.isArray(stored) ? stored : [];
  if (kept === '' || kept.length > MAX_SEARCH_CHARS || list[0] === kept) return null;
  const out = [kept];
  for (let i = 0; i < list.length && out.length < MAX_SEARCHES; i++) {
    const old = list[i];
    if (typeof old === 'string' && old.toLowerCase() !== kept.toLowerCase()) out.push(old);
  }
  return out;
}
