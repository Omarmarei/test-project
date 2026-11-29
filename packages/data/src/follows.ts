/**
 * The followed texts (RELAY step 68d1, PLAN-2 §6.7 "Follow my team"): the words the user asked
 * Lablo to look for in the guides' titles, in the profile's optional field `follows` (no field
 * when there are none, so no version bump). Settings › "My teams" lists them with the programmes
 * to come that match (the extras worker's scan, step 68c); 68e adds a switch to each.
 *
 * - **A follow** is `{ text }`: an object, so a later step can add to it without a new shape. The
 *   text is trimmed, each run of white space one space, at most `FOLLOW_TEXT_MAX` code units (cut
 *   without leaving half of a surrogate pair); an empty one is refused.
 * - **At most `MAX_FOLLOWS`**, the scan's limit of texts in one pass: an add at the cap writes
 *   nothing.
 * - **One per text:** a text equal to one there, ignoring case, writes nothing.
 * - **The order** is the order added.
 * - **Not a source's:** a source's removal keeps them. **The backup** sends the document whole; a
 *   follow holds no login, so a backup without logins keeps it too.
 *
 * Main and settings.js read them through `@lablo/data/client`, so this module imports nothing.
 */

/** One followed text. */
export interface Follow {
  /** As `followText` leaves it: 1 to `FOLLOW_TEXT_MAX` code units. */
  text: string;
}

/** A change to the followed texts. */
export type FollowChange =
  /** Follows `text` (as `followText` leaves it), after the others. */
  | { op: 'add'; text: string }
  /** Stops following the text stored as `text`. */
  | { op: 'remove'; text: string };

/** The most texts a profile follows: the guide scan's texts in one pass (`SCAN_TEXTS_MAX`). */
export const MAX_FOLLOWS = 10;
/** A followed text: at most this many UTF-16 code units. */
export const FOLLOW_TEXT_MAX = 40;

/**
 * `text` as a follow keeps it: trimmed, each run of white space one space, cut to
 * `FOLLOW_TEXT_MAX` without leaving half of a surrogate pair (`''`: nothing left).
 */
export function followText(text: string): string {
  const words = text.trim().split(/\s+/);
  const joined = words.join(' ');
  if (joined.length <= FOLLOW_TEXT_MAX) return joined;
  const cut = joined.slice(0, FOLLOW_TEXT_MAX);
  const last = cut.charCodeAt(cut.length - 1);
  return (last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut).trim();
}

/** Whether `a` and `b` are the same text to follow (case ignored). */
export function sameFollow(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

/** Whether `value` is a stored follow. */
function isFollow(value: unknown): value is Follow {
  if (typeof value !== 'object' || value === null) return false;
  const text = (value as { text?: unknown }).text;
  return typeof text === 'string' && text !== '' && followText(text) === text;
}

/**
 * The followed texts of a profile document of any version, in the order added: entries that
 * aren't follows left out, and a text's later repeats; the first `MAX_FOLLOWS`. A document
 * without them (written before step 68d1) has none. Each one is a copy.
 */
export function followsOf(doc: unknown): Follow[] {
  const stored = typeof doc === 'object' && doc !== null ? (doc as { follows?: unknown }).follows : undefined;
  const out: Follow[] = [];
  if (!Array.isArray(stored)) return out;
  for (let i = 0; i < stored.length && out.length < MAX_FOLLOWS; i += 1) {
    const entry = stored[i] as unknown;
    if (!isFollow(entry)) continue;
    let repeat = false;
    for (let k = 0; k < out.length && !repeat; k += 1) repeat = sameFollow(out[k]!.text, entry.text);
    if (!repeat) out.push({ text: entry.text });
  }
  return out;
}

/**
 * The followed texts after `change` (a new list: `followsOf`, with the change), or `null` when it
 * changes nothing: an empty text, one followed already, an add at the cap, or a remove of a text
 * not there.
 */
export function applyFollowChange(doc: unknown, change: FollowChange): Follow[] | null {
  if (typeof change.text !== 'string') return null;
  const list = followsOf(doc);
  if (change.op === 'remove') {
    for (let i = 0; i < list.length; i += 1) {
      if (list[i]!.text !== change.text) continue;
      list.splice(i, 1);
      return list;
    }
    return null;
  }
  const text = followText(change.text);
  if (text === '' || list.length >= MAX_FOLLOWS) return null;
  for (let i = 0; i < list.length; i += 1) if (sameFollow(list[i]!.text, text)) return null;
  list.push({ text });
  return list;
}
